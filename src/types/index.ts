export type EnergyLevel = 'high' | 'medium' | 'low'

export type MoodType =
  | 'calm'
  | 'motivated'
  | 'anxious'
  | 'low'
  | 'tired'
  | 'numb'

export type CyclePhase =
  | 'menstrual'
  | 'follicular'
  | 'ovulation'
  | 'luteal'

export type SleepQuality = 'good' | 'okay' | 'poor'

export interface ScheduleCard {
  id: string
  time?: string
  duration?: string
  label: string
  note?: string
  tip?: string
  style?: 'default' | 'highlight' | 'rest' | 'break'
  iconColor?: string
  done: boolean
}

export interface ScheduleSection {
  id: string
  title: string
  cards: ScheduleCard[]
}

export interface DaySchedule {
  id: string
  user_id: string
  date: string
  sections: ScheduleSection[]
  energy?: EnergyLevel
  intention?: string
  created_at: string
}

export interface Habit {
  id: string
  user_id: string
  name: string
  icon: string
  streak: number
  completed_today: boolean
  created_at: string
}

export interface MoodEntry {
  id: string
  user_id: string
  date: string
  mood: MoodType
  energy: EnergyLevel
  sleep_quality: SleepQuality
  reflection?: string
  brain_dump?: string
  created_at: string
}

export interface JobApplication {
  id: string
  user_id: string
  company: string
  role: string
  status: 'applied' | 'interviewed' | 'waiting' | 'offered' | 'rejected'
  date: string
  notes?: string
  created_at: string
}
