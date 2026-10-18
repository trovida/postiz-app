import { getT } from '@gitroom/react/translation/get.translation.service.backend';
import { MediaLayoutComponent } from '@gitroom/frontend/components/new-layout/layout.media.component';
import { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: `${t('social_publishing', 'Social publishing')} · ${t('media', 'Media')}`,
    description: '',
  };
}

export default async function Page() {
  return <MediaLayoutComponent />
}
