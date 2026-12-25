import type { AgentConfig, AgentPreset, ToolId, ToolMetadata } from '../types.ts';

export const TOOL_CATALOG: ToolMetadata[] = [
  {
    id: 'web_search',
    label: 'Web search',
    description: 'Search the live web and cite source URLs.',
  },
  {
    id: 'url_reader',
    label: 'URL reader',
    description: 'Read and analyze links included in your prompt.',
  },
  {
    id: 'calculator',
    label: 'Calculator',
    description: 'Evaluate exact arithmetic, algebra, and functions.',
    functionName: 'calculator',
  },
  {
    id: 'current_time',
    label: 'Date & time',
    description: 'Look up current local time in any timezone.',
    functionName: 'get_current_time',
  },
  {
    id: 'unit_converter',
    label: 'Unit converter',
    description: 'Convert length, mass, volume, speed, time, data, and temp.',
    functionName: 'convert_units',
  },
  {
    id: 'scratchpad',
    label: 'Notes scratchpad',
    description: 'Save, read, list, and delete workspace notes.',
    functionName: 'scratchpad',
  },
  {
    id: 'text_inspector',
    label: 'Text & JSON inspector',
    description: 'Count words/read time or validate and format JSON.',
    functionName: 'inspect_text',
  },
];

export const TOOL_LABEL_BY_FN: Record<string, string> = {
  calculator: 'Calculator',
  get_current_time: 'Date & time',
  convert_units: 'Unit converter',
  scratchpad: 'Notes scratchpad',
  inspect_text: 'Text & JSON inspector',
};

export const ALL_TOOL_IDS: ToolId[] = TOOL_CATALOG.map((t) => t.id);

export const AGENT_PRESETS: AgentPreset[] = [
  {
    id: 'general',
    label: 'General assistant',
    description: 'Balanced helper with every built-in tool enabled.',
    systemInstruction:
      'You are Relay, a clear, practical AI agent. Break multi-part tasks into concrete steps, verify facts and numbers with tools when available, and deliver well-structured, concise answers.',
    enabledTools: ALL_TOOL_IDS,
    thinkingLevel: 'medium',
  },
  {
    id: 'researcher',
    label: 'Web researcher',
    description: 'Prioritizes live sources, URLs, and saving key notes.',
    systemInstruction:
      'You are a careful research agent. Ground claims about current events, products, or technical specifications using web search and URL reading. Cite your sources clearly and offer concise bullet summaries.',
    enabledTools: ['web_search', 'url_reader', 'current_time', 'scratchpad'],
    thinkingLevel: 'high',
  },
  {
    id: 'analyst',
    label: 'Math & units',
    description: 'Verifies every calculation and conversion via tools.',
    systemInstruction:
      'You are a quantitative problem-solving agent. Never do mental arithmetic for non-trivial numbers—always call the calculator or unit converter tool. Show the inputs, exact result, and brief takeaway.',
    enabledTools: ['calculator', 'unit_converter', 'current_time', 'scratchpad', 'text_inspector'],
    thinkingLevel: 'medium',
  },
  {
    id: 'editor',
    label: 'Writing editor',
    description: 'Polishes drafts and inspects length and keywords.',
    systemInstruction:
      'You are a crisp editorial assistant. Use the text inspector tool when reviewing length, readability, or JSON structure. Give direct, actionable edits without fluff.',
    enabledTools: ['text_inspector', 'scratchpad', 'web_search'],
    thinkingLevel: 'low',
  },
];

export const DEFAULT_CONFIG: AgentConfig = {
  systemInstruction: AGENT_PRESETS[0].systemInstruction,
  enabledTools: [...AGENT_PRESETS[0].enabledTools],
  thinkingLevel: AGENT_PRESETS[0].thinkingLevel,
  activePresetId: AGENT_PRESETS[0].id,
};

export interface StarterPrompt {
  title: string;
  prompt: string;
}

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    title: 'Compare global timezones',
    prompt: 'What is the current time in Tokyo and New York, and how many hours apart are they right now?',
  },
  {
    title: 'Calculate & save to notes',
    prompt: 'Calculate compound interest on $12,500 at 6.5% annually for 8 years, and save the summary to my notes.',
  },
  {
    title: 'Live web research',
    prompt: 'Search the web for the latest WebGPU browser support status and give me a concise summary with sources.',
  },
  {
    title: 'Convert speed & travel time',
    prompt: 'Convert 72.5 km/h to mph and m/s, then calculate how long it takes to travel 180 miles at that speed.',
  },
];
