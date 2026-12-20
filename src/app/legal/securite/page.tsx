import { LegalPage, legalMetadata } from '../legalPage'

export const generateMetadata = () => legalMetadata('safety')

export default function Page() {
  return <LegalPage docKey="safety" />
}
