import { getT } from '@gitroom/react/translation/get.translation.service.backend';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { AfterActivate } from '@gitroom/frontend/components/auth/after.activate';
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: `${t('social_publishing', 'Social publishing')} · ${t('activate_your_account', 'Activate your account')}`,
    description: '',
  };
}
export default async function Auth() {
  return <AfterActivate />;
}
