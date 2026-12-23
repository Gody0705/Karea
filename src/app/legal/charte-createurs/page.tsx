import { LegalPage, legalMetadata } from '../legalPage'

export const generateMetadata = () => legalMetadata('charter')

export default function Page() {
  return <LegalPage docKey="charter" />
}
