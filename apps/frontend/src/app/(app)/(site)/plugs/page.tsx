import { getT } from '@gitroom/react/translation/get.translation.service.backend';
import { Plugs } from '@gitroom/frontend/components/plugs/plugs';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: `${t('social_publishing', 'Social publishing')} · ${t('automations', 'Automations')}`,
    description: '',
  };
}
export default async function Index() {
  return <Plugs />;
}
