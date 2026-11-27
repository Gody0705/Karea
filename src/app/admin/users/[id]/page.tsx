import { AdminUserDetail } from '@/components/admin/AdminUserDetail'

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <AdminUserDetail key={id} userId={id} />
}
