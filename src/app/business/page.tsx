import { redirect } from 'next/navigation'

export default function BusinessPage() {
  redirect('/auth/login?role=restaurant')
}
