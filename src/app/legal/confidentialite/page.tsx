import { LegalPage, legalMetadata } from '../legalPage'

export const generateMetadata = () => legalMetadata('privacy')

export default function Page() {
  return <LegalPage docKey="privacy" />
}
