import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { WomenInfo } from '@/components/signup/WomenInfo'

export default function WomenInfoPage() {
  return (
    <LocaleProvider namespaces={['common', 'women']}>
      <WomenInfo />
    </LocaleProvider>
  )
}
