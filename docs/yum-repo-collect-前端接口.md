# YUM 仓库采集：前端接口说明

网关前缀：`/sjxy-console`。下文路径都省略这个前缀。

## 1. YUM 源列表（仓库管理页）

`GET /secops/api/secops/v2/yum-repo/configs`

原有字段不变，新增 3 个字段，都按“每个源最近一次采集”计算：

| 字段 | 类型 | 说明 |
|---|---|---|
| `lastCollectStatus` | string | **新增。** `SUCCESS` / `FAILED` / `RUNNING` / `NOT_COLLECTED`。采集超过 30 分钟仍未结束的，按 `FAILED` 返回 |
| `lastCollectAt` | datetime \| null | **新增。** 最近一次采集时间 |
| `lastErrorMessage` | string \| null | **新增。** 失败原因。一个配置有多个 baseurl 时，格式为 `地址：原因`，用“；”分隔 |
| `packageCount` | number | 当前有效快照的包数（失败的采集不会覆盖它） |
| `collectStatus` | string \| null | 当前有效快照的状态，只反映成功的那次，**不要再用它判断失败** |

前端改法：

| 列 | 现在 | 改成 |
|---|---|---|
| 更新时间 | `updateTime \|\| createTime` | `lastCollectAt`，为空显示 `-` |
| 采集状态 | `collectStatus` | `lastCollectStatus`：`SUCCESS` 采集成功、`FAILED` 采集失败、`RUNNING` 采集中、`NOT_COLLECTED` 未采集；`FAILED` 时悬停显示 `lastErrorMessage` |
| 包数量 | `packageCount` | 不变 |

RHEL 8 地址如果填到了镜像根目录，`lastErrorMessage` 里会直接给出建议的 `.../BaseOS` 和 `.../AppStream` 地址。

## 2. 单个仓库状态

`GET /secops/api/secops/v2/yum-repo/repos/{sourceId}/status`

同样新增 `lastCollectStatus`、`lastCollectAt`、`lastErrorMessage`，含义同上，适合点“采集”后轮询。

## 3. 全部采集

`POST /secops/api/secops/v2/yum-repo/collect/all`（无请求体）

页面按钮直接调用时，返回的是提交结果，采集本身是异步的：

```json
{
  "total": 2, "successCount": 2, "failCount": 0,
  "results": [
    { "dcDataId": "...", "sourceId": "...", "snapshotId": "...", "snapshotIds": "id1,id2" },
    { "dcDataId": "...", "error": "提交失败原因" }
  ]
}
```

前端点击后提示“已提交采集”，然后刷新列表或轮询第 2 节的状态接口。

由 REST 作业或定时任务调用时（请求带 `X-Run-Id` 请求头，作业平台会自动带上），返回值额外包含 `"status": "RUNNING"` 和 `message`。这时作业运行记录先显示“运行中”，等全部仓库采集结束后，再写入最终结果，见第 4 节。

## 4. 作业运行记录（定时采集结果）

作业配置不用改：REST 作业仍然调用 `POST .../yum-repo/collect/all`。

### 4.1 运行记录列表

沿用现有接口：`GET /workflow/api/workflow/dashboard/list-run-logs?jobId={jobId}&...`

| `status` | 含义 |
|---|---|
| `RUNNING` | 正在采集 |
| `COMPLETED` | 全部仓库采集成功 |
| `FAILED` | 至少一个仓库失败；`error` 里有汇总，例如“共 5 个仓库，成功 4，失败 1。失败：xx（地址）：原因” |

### 4.2 运行记录详情

`GET /workflow/api/workflow/runlogs/{runId}/result`

逐仓库结果在 **`data`** 字段里（`detail` 字段只有 `statusCode`/`contentType`，不用看）：

```json
{
  "runId": "1f7575e0c7574db8bb6354cddfc2174c",
  "status": "FAILED",
  "jobType": "rest",
  "startTime": "2026-12-09T17:12:09+08:00",
  "endTime": "2026-12-09T17:12:18+08:00",
  "error": "共 5 个仓库，成功 4，失败 1。失败：自测失败仓库（http://127.0.0.1:18999/nope/x86_64）：网络连接失败: Connection refused ...",
  "data": {
    "total": 5,
    "success": 4,
    "failed": 1,
    "message": "共 5 个仓库，成功 4，失败 1。失败：...",
    "repos": [
      { "name": "自测失败仓库", "repoUrl": "http://127.0.0.1:18999/nope/x86_64", "status": "FAILED", "error": "网络连接失败: ..." },
      { "name": "麒麟官方", "repoUrl": "https://update.cs2c.com.cn/NS/V10/V10SP3/os/adv/lic/base/x86_64", "status": "SUCCESS", "packageCount": 15502 }
    ]
  }
}
```

`data.repos[]` 字段：

| 字段 | 说明 |
|---|---|
| `name` | 配置名称（没有名称时为地址） |
| `repoUrl` | 仓库地址；提交阶段就失败的配置为 null，`name` 为配置 ID |
| `status` | `SUCCESS` / `FAILED` / `TIMEOUT`（超过 30 分钟未采集完） |
| `packageCount` | 采集到的包数，失败时没有该字段 |
| `error` | 失败原因，成功时没有该字段 |

失败的仓库排在前面。

前端展示建议：详情页顶部显示 `data.message`，下方用表格列出 `data.repos`，表格列为“名称、地址、状态、包数、失败原因”，`status != SUCCESS` 的行标红。只有 `data.total` 存在时才渲染这张表，这样不会影响其他 REST 作业，它们的 `data` 只有 `statusCode`/`contentType`。
