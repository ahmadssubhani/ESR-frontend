import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceApi } from '@/lib/api/workspace-api-auth'
import { IMAGE_FIELDS, readImageUpload, removeStoredFiles, storeImage, syncCover } from '@/lib/restaurant-images-server'

type Params = { params: Promise<{ id: string }> }

type Workspace = Exclude<Awaited<ReturnType<typeof requireWorkspaceApi>>, { response: unknown }>

/** The photo only if it belongs to the signed-in owner's restaurant. */
async function findOwnImage(auth: Workspace, id: string) {
  const { data } = await auth.db
    .from('restaurant_images')
    .select('id, restaurant_id, storage_path, cover')
    .eq('id', id)
    .eq('restaurant_id', auth.restaurantId)
    .maybeSingle()
  return data
}

/** `{ "cover": true }` makes this photo the cover shown on the restaurant's public page. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || (body as { cover?: unknown }).cover !== true) {
    return NextResponse.json({ error: 'Send { "cover": true } to choose the cover photo.' }, { status: 400 })
  }
  const image = await findOwnImage(auth, id)
  if (!image) return NextResponse.json({ error: 'Photo not found.' }, { status: 404 })

  const { error: unsetError } = await auth.db.from('restaurant_images').update({ cover: false }).eq('restaurant_id', auth.restaurantId).neq('id', id)
  const { error: setError } = unsetError ? { error: unsetError } : await auth.db.from('restaurant_images').update({ cover: true }).eq('id', id)
  if (unsetError || setError) return NextResponse.json({ error: 'The cover photo could not be changed.' }, { status: 500 })
  const synced = await syncCover(auth.db, auth.restaurantId)
  if ('error' in synced) return NextResponse.json({ error: 'The cover photo could not be changed.' }, { status: 500 })
  return NextResponse.json({ message: 'Cover photo updated.', cover_url: synced.coverUrl })
}

/** Replaces the file of one photo (multipart field `file`), keeping its place and cover status. */
export async function PUT(request: NextRequest, { params }: Params) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const image = await findOwnImage(auth, id)
  if (!image) return NextResponse.json({ error: 'Photo not found.' }, { status: 404 })

  const upload = await readImageUpload(request)
  if ('error' in upload) return NextResponse.json({ error: upload.error }, { status: upload.status })
  const stored = await storeImage(auth.db, auth.restaurantId, 'gallery', upload)
  if ('error' in stored) return NextResponse.json({ error: `The photo could not be uploaded: ${stored.error}` }, { status: 502 })

  const { data: row, error } = await auth.db
    .from('restaurant_images')
    .update({ image_url: stored.url, storage_path: stored.path })
    .eq('id', id)
    .select(IMAGE_FIELDS)
    .single()
  if (error || !row) {
    await removeStoredFiles(auth.db, [stored.path])
    return NextResponse.json({ error: 'The photo could not be replaced.' }, { status: 500 })
  }
  await removeStoredFiles(auth.db, [image.storage_path])
  if (image.cover) {
    const synced = await syncCover(auth.db, auth.restaurantId)
    if ('error' in synced) console.error('Could not update the cover photo:', synced.error)
  }
  return NextResponse.json(row)
}

/** Removes a photo and its file. If it was the cover, the next photo becomes the cover. */
export async function DELETE(_: NextRequest, { params }: Params) {
  const { id } = await params
  const auth = await requireWorkspaceApi()
  if ('response' in auth) return auth.response
  const image = await findOwnImage(auth, id)
  if (!image) return NextResponse.json({ error: 'Photo not found.' }, { status: 404 })

  const { error } = await auth.db.from('restaurant_images').delete().eq('id', id).eq('restaurant_id', auth.restaurantId)
  if (error) return NextResponse.json({ error: 'The photo could not be removed.' }, { status: 500 })
  await removeStoredFiles(auth.db, [image.storage_path])
  const synced = await syncCover(auth.db, auth.restaurantId)
  if ('error' in synced) console.error('Could not update the cover photo:', synced.error)
  return NextResponse.json({ message: 'Photo removed.', cover_url: 'coverUrl' in synced ? synced.coverUrl : undefined })
}
