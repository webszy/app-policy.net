import type { Checkpoint } from './progress.ts'

const cell = (s: string) =>
  s.replace(/[\r\n]+/g, ' ').replace(/[\\|`[\]<>*_!&]/g, (c) => `&#${c.codePointAt(0)};`)
const reasons: Record<string, string> = {
  chart_source_permission_unverified: '榜单来源许可待核实',
  kids_chart_requires_licensed_import: '待导入获准的 Kids 排名',
  robots_disallowed: '来源 robots.txt 限制自动访问',
  budget_threshold: '额度达到停止派发线',
  budget_unknown: '账户额度未知',
  completed: '队列已完成',
  no_authorized_app_sources: '现有来源没有可派发的 App 地区任务',
  app_limit_reached: '已达到本轮独立 App 上限',
  interrupted: '运行中断',
  next_region_finished: '单地区任务已结束'
}
const status: Record<string, string> = {
  running: '正在处理',
  completed: '已完成',
  pending: '待处理',
  pending_snapshot: '等待冻结排名',
  ready: '已有排名',
  unavailable: '来源不可用',
  partial: '已处理，有待跟进项',
  blocked: '受限',
  failed: '失败',
  paused: '已暂停'
}
export function renderProgress(cp: Checkpoint, publicView = false) {
  const c = cp.counts,
    r = cp.latest_run
  function app(p: Checkpoint['next_position']) {
    if (!p) return '无'
    if (!p.chart) return `${p.storefront.toUpperCase()} 独立任务，${publicView ? 'App 身份见本地检查点' : `${cell(p.app_name ?? '名称未知')}（${p.app_id}）`}`
    if (!p.app_id) return `${p.chart}，等待冻结排名`
    const identity = publicView ? 'App 身份见本地检查点' : `${cell(p.app_name ?? '名称未知')}（${p.app_id}）`
    return `${p.chart} 第 ${p.rank} 名，${identity}`
  }
  const text = [
    '# 法律协议采集进度',
    '',
    `截至 ${cp.updated_at}（UTC），${status[cp.status]}。目标设备为 iPhone。美中两区各榜按来源声明的设备范围保留最多 100 个原始位置。`,
    '',
    '| 全局指标 | 数量 |',
    '| --- | ---: |',
    `| 已结算榜单（含部分成功） | ${c.completed_charts} / ${cp.charts.length} |`,
    `| 已处理排名位置 | ${c.processed_positions} |`,
    `| 独立 App / 地区记录 / 已结算地区 | ${c.apps} / ${c.app_storefronts} / ${c.finished_regions} |`,
    `| 隐私协议 / 使用协议 | ${c.privacy_documents} / ${c.terms_documents} |`,
    `| 独立 Markdown / 重复文档 | ${c.markdown} / ${c.duplicate_documents} |`,
    `| 失败队列 / 待审核队列 | ${c.failed} / ${c.needs_review} |`,
    '',
    '每个排名位置计一次，同一地区的 App 只结算一次。组合协议可计入两种协议。重复文档按地区与来源的历史版本数减去独立正文数计算。失败与待审核取各自问题索引的行数。',
    '',
    '## 当前位置',
    '',
    `- 当前榜单为 ${cp.current ? `${cp.current.storefront}.${cp.current.chart}.${cp.current.category_id}（${cell(cp.current.category)}）` : '无'}。`,
    `- 当前快照为 ${cp.current?.snapshot_id ?? '待取得'}。`,
    `- 最后处理完成的 App 为 ${app(cp.last_completed_app)}。`,
    `- 下一个待处理 App 为 ${app(cp.next_position)}。`,
    `- 在途地区为 ${cp.unfinished_app ? `${app(cp.unfinished_app)}，阶段 ${cp.unfinished_app.stage}` : '无'}。`,
    `- 剩余 ${cp.remaining_charts} 个榜单，待处理地区数为 ${cp.remaining_regions ?? '未知'}。`,
    '',
    '## 最近运行',
    '',
    `- 本轮编号为 \`${cp.run_id}\`。`,
    `- 本轮新增 ${cp.new_documents} 份去重 Markdown。`,
    `- 最近结算${r ? `了 ${r.processed_regions} 个地区，新增 ${r.new_markdown} 份 Markdown，重复 ${r.duplicate_documents} 份，失败 ${r.failed_regions} 个地区，待审核 ${r.needs_review_regions} 个地区（\`${r.run_id}\`）` : '记录为空'}。`,
    `- 停止原因为 ${cp.stop_reason ? `${reasons[cp.stop_reason] ?? cp.stop_reason}（\`${cp.stop_reason}\`）` : '运行中'}。`,
    `- 确定性数据校验${cp.integrity.valid ? '通过' : `未通过（${cp.integrity.error}）`}。`,
    `- 已完成 ${cp.batch.checks} 次十项批次检查，本批累计 ${cp.batch.since_check.regions} 个地区、${cp.batch.since_check.markdown} 份新 Markdown。`,
    ''
  ]
  for (const [region, title] of [
    ['us', '美国区'],
    ['cn', '中国区']
  ]) {
    const charts = cp.charts.filter((x) => x.storefront === region)
    text.push(
      `## ${title}榜单`,
      '',
      `已结算 ${charts.filter((x) => ['completed', 'partial'].includes(x.status)).length} / ${charts.length} 个榜单，已处理 ${charts.reduce((n, x) => n + x.positions, 0)} 个排名位置。`,
      '',
      '| 榜型 | 分类 | 分类 ID | 来源设备范围 | 已处理 / 快照排名数 | 状态 | 原因 |',
      '| --- | --- | --- | --- | ---: | --- | --- |'
    )
    for (const x of charts)
      text.push(
        `| ${x.chart} | ${cell(x.category)} | ${x.category_id} | ${x.source_device_scope ?? 'unspecified'} | ${x.positions} / ${x.ranked ?? '未知'} | ${status[x.status]} | ${x.reason ? (reasons[x.reason] ?? cell(x.reason)) : '—'} |`
      )
    text.push('')
  }
  return text.join('\n')
}
