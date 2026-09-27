export interface Me {
  authenticated: boolean
  user?: string
  admin?: boolean
  signup_open?: boolean
  signup_needs_code?: boolean
  model?: string
}

export interface UnitSummary {
  id: number
  title: string
  subject?: string
  chars: number
  has_guide: boolean
  total: number
  correct: number
  updated_at?: string
}

export interface StudyGuide {
  one_line: string
  topics: string[]
  terms: { term: string; desc: string }[]
  sequence: { when: string; event: string }[]
  examples: { name: string; desc: string }[]
  connections: { cause: string; effect: string }[]
  pitfalls: string[]
}

export interface UnitDetail extends UnitSummary {
  content: string
  guide: StudyGuide | null
  topics: string[]
}

export interface QuizSummary {
  id: number
  title: string
  total: number
  answered: number
  correct: number
  created_at?: string
}

export type QuestionType = 'mcq' | 'ox' | 'sequence' | 'matching' | 'short'

export interface Question {
  id: number
  position: number
  unit_id: number
  type: QuestionType
  question: string
  choices: string[]
  prompts: string[]
  answered: boolean
  excluded: boolean
  topic?: string
  answer?: number | number[] | { text: string; accepted: string[] }
  user_answer?: number | number[] | string
  explanation?: string
  evidence?: string
  is_correct?: boolean
  feedback?: string
}

export interface QuizDetail {
  id: number
  mode: 'initial' | 'weak' | 'retry'
  title: string
  unit_ids: number[]
  questions: Question[]
}

export interface JobResponse<T> {
  status: 'running' | 'done'
  result: T | null
  http_status: number | null
}
