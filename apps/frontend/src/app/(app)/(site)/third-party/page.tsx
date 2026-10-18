import { getT } from '@gitroom/react/translation/get.translation.service.backend';
import { ThirdPartyComponent } from '@gitroom/frontend/components/third-parties/third-party.component';

export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isSsoOnly } from '@gitroom/helpers/utils/sso.only';
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: `${t('social_publishing', 'Social publishing')} · ${t('apps', 'Apps')}`,
    description: '',
  };
}
export default async function Index() {
  // Trovida: hidden from the nav in Trovida mode (ADD-16); a deep link fails closed.
  if (isSsoOnly()) {
    notFound();
  }
  return <ThirdPartyComponent />;
}
