import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { WomenInfo } from './WomenInfo'

export default function WomenInfoPage() {
  return (
    <LocaleProvider namespaces={['common', 'women']}>
      <WomenInfo />
    </LocaleProvider>
  )
}
