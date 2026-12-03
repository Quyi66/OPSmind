/**
 * 测试路由配置
 * 仅在开发环境使用
 */

export const testRoutes = [
  {
    // 兼容旧的流水线开发入口。
    path: '/pipeline-demo',
    redirect: { name: 'automation-pipelines' }
  }
]
