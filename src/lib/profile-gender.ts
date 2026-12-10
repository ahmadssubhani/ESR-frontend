import type { ProfileGender } from '@/types/database'

export const PROFILE_GENDER_OPTIONS: ReadonlyArray<{ value: ProfileGender; label: string }> = [
  { value: 'woman', label: 'Woman' },
  { value: 'man', label: 'Man' },
  { value: 'non_binary', label: 'Non-binary' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
]

export function isProfileGender(value: unknown): value is ProfileGender {
  return PROFILE_GENDER_OPTIONS.some((option) => option.value === value)
}
