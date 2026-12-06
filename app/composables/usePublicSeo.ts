import { toValue, type MaybeRefOrGetter } from 'vue';
import { SITE_URL } from '~~/shared/utils/seo';
import { SITE_CONFIG } from '~/utils/constants.js';

export function usePublicSeo(
  name: MaybeRefOrGetter<string>,
  description: MaybeRefOrGetter<string>,
  path: MaybeRefOrGetter<string>,
) {
  const title = () => {
    const pageName = toValue(name);
    return pageName === SITE_CONFIG.name ? pageName : `${pageName}｜${SITE_CONFIG.name}`;
  };
  const pageUrl = () => `${SITE_URL}${toValue(path)}`;

  useSeoMeta({
    title,
    description: () => toValue(description),
    ogTitle: title,
    ogDescription: () => toValue(description),
    ogUrl: pageUrl,
    twitterTitle: title,
    twitterDescription: () => toValue(description),
  });
  useHead(() => ({ link: [{ rel: 'canonical', href: pageUrl() }] }));
}
