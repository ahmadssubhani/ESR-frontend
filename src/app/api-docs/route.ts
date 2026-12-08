import { swaggerHtml } from '@/lib/swagger-html'

export async function GET() {
  return new Response(swaggerHtml, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  })
}
