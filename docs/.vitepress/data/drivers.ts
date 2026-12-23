export interface DriverRow {
  crate: string
  names: string[]
  protocols: string[]
  endpoints: string[]
  catalog: 'live' | 'none'
  balance: 'yes' | 'no'
}

export const DRIVERS: DriverRow[] = [
  { crate: 'agentrouter', names: ['agentrouter'], protocols: ['openai-responses', 'anthropic-messages'], endpoints: ['https://agentrouter.org/v1', 'https://ps.air-outer.com/v1'], catalog: 'live', balance: 'no' },
  { crate: 'agnes', names: ['agnes-intl', 'agnes-cn'], protocols: ['openai-completions'], endpoints: ['https://apihub.agnes-ai.com/v1', 'https://api.agnes-ai.cn/v1'], catalog: 'live', balance: 'no' },
  { crate: 'amd', names: ['amd'], protocols: ['openai-completions'], endpoints: ['https://developer.amd.com.cn/radeon/api/v1'], catalog: 'live', balance: 'no' },
  { crate: 'anthropic', names: ['anthropic'], protocols: ['anthropic-messages'], endpoints: ['https://api.anthropic.com'], catalog: 'live', balance: 'no' },
  { crate: 'bai', names: ['bai'], protocols: ['openai-completions'], endpoints: ['https://api.b.ai/v1', 'https://api.baigateway.io/v1', 'https://api.bairouter.io/v1'], catalog: 'live', balance: 'no' },
  { crate: 'bilibili', names: ['bilibili'], protocols: ['openai-completions'], endpoints: ['https://index-translate.bilibili.com/v1'], catalog: 'live', balance: 'no' },
  { crate: 'cloudflare', names: ['cloudflare'], protocols: ['openai-completions'], endpoints: ['https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1'], catalog: 'none', balance: 'no' },
  { crate: 'custom', names: ['custom'], protocols: ['openai-completions', 'openai-responses', 'anthropic-messages', 'gemini'], endpoints: [], catalog: 'live', balance: 'no' },
  { crate: 'deepseek', names: ['deepseek'], protocols: ['openai-completions', 'anthropic-messages'], endpoints: ['https://api.deepseek.com'], catalog: 'live', balance: 'yes' },
  { crate: 'gemini', names: ['gemini'], protocols: ['gemini'], endpoints: ['https://generativelanguage.googleapis.com'], catalog: 'live', balance: 'no' },
  { crate: 'minimaxi', names: ['minimaxi'], protocols: ['openai-completions', 'anthropic-messages'], endpoints: ['https://api.minimax.io', 'https://api.minimax.cn'], catalog: 'live', balance: 'no' },
  { crate: 'modelscope', names: ['modelscope'], protocols: ['openai-completions'], endpoints: ['https://api-inference.modelscope.cn/v1'], catalog: 'live', balance: 'no' },
  { crate: 'moonshot', names: ['moonshot'], protocols: ['openai-completions', 'openai-responses', 'anthropic-messages'], endpoints: ['https://api.moonshot.ai', 'https://api.moonshot.cn'], catalog: 'live', balance: 'no' },
  { crate: 'moss', names: ['moss'], protocols: ['openai-completions', 'openai-responses', 'anthropic-messages'], endpoints: ['https://api.mosi.cn/v1'], catalog: 'live', balance: 'no' },
  { crate: 'nvidia', names: ['nvidia'], protocols: ['openai-completions'], endpoints: ['https://integrate.api.nvidia.com/v1'], catalog: 'live', balance: 'no' },
  { crate: 'ollama', names: ['ollama'], protocols: ['openai-completions'], endpoints: [], catalog: 'live', balance: 'no' },
  { crate: 'openai', names: ['openai'], protocols: ['openai-completions', 'openai-responses'], endpoints: ['https://api.openai.com/v1'], catalog: 'live', balance: 'no' },
  { crate: 'opencode', names: ['opencode-zen', 'opencode-go'], protocols: ['openai-completions', 'anthropic-messages'], endpoints: ['https://opencode.ai/inference/openai/v1', 'https://opencode.ai/inference', 'https://opencode.ai/inference/go/openai/v1', 'https://opencode.ai/inference/go'], catalog: 'live', balance: 'no' },
  { crate: 'openrouter', names: ['openrouter'], protocols: ['openai-completions'], endpoints: ['https://openrouter.ai/api/v1'], catalog: 'live', balance: 'yes' },
  { crate: 'sensenova', names: ['sensenova'], protocols: ['openai-completions'], endpoints: ['https://token.sensenova.cn/v1'], catalog: 'live', balance: 'no' },
  { crate: 'xiaomi', names: ['xiaomi'], protocols: ['openai-completions', 'anthropic-messages'], endpoints: ['https://api.xiaomimimo.com', 'https://token-plan-cn.xiaomimimo.com'], catalog: 'live', balance: 'no' },
  { crate: 'zai', names: ['zai'], protocols: ['openai-completions', 'anthropic-messages'], endpoints: ['https://api.z.ai', 'https://open.bigmodel.cn'], catalog: 'none', balance: 'no' },
]

export const ROUTING_STRATEGIES = [
  'ordered',
  'weighted',
] as const

export const CREDENTIAL_POLICIES = ['rotate', 'ordered', 'weighted'] as const
