import { getT } from '@gitroom/react/translation/get.translation.service.backend';
import { LifetimeDeal } from '@gitroom/frontend/components/billing/lifetime.deal';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: `${t('social_publishing', 'Social publishing')} · ${t('page_title_lifetime_deal', 'Lifetime deal')}`,
    description: '',
  };
}
export default async function Page() {
  return <LifetimeDeal />;
}
