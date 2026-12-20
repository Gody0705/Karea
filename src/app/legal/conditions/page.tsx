import { LegalPage, legalMetadata } from '../legalPage'

export const generateMetadata = () => legalMetadata('terms')

export default function Page() {
  return <LegalPage docKey="terms" />
}
