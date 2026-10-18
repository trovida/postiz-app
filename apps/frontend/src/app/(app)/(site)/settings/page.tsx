import { getT } from '@gitroom/react/translation/get.translation.service.backend';
import { SettingsPopup } from '@gitroom/frontend/components/layout/settings.component';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: `${t('social_publishing', 'Social publishing')} · ${t('settings', 'Settings')}`,
    description: '',
  };
}
export default async function Index(props: {
  searchParams: Promise<{
    code: string;
  }>;
}) {
  const searchParams = await props.searchParams;
  return <SettingsPopup />;
}
