import type { Article, Lang, PageRoute } from '../types';

export function getArticleTitle(article: Pick<Article, 'title_ar' | 'title_en'>, lang: Lang): string {
  return lang === 'en' ? article.title_en || article.title_ar : article.title_ar;
}

export function getArticleSummary(article: Pick<Article, 'summary_ar' | 'summary_en'>, lang: Lang): string {
  return lang === 'en' ? article.summary_en || article.summary_ar : article.summary_ar;
}

export function getArticleContent(article: Pick<Article, 'content_ar' | 'content_en'>, lang: Lang): string {
  return lang === 'en' ? article.content_en || article.content_ar : article.content_ar;
}

export function getArticleVerificationReason(
  article: Pick<Article, 'verification_reason_ar' | 'verification_reason_en'>,
  lang: Lang
): string {
  return lang === 'en'
    ? article.verification_reason_en || article.verification_reason_ar
    : article.verification_reason_ar;
}

export function getArticleAnalysis(
  article: Pick<Article, 'ai_analysis_ar' | 'ai_analysis_en'>,
  lang: Lang
): string {
  return lang === 'en'
    ? article.ai_analysis_en || article.ai_analysis_ar
    : article.ai_analysis_ar;
}

export function getArticleVideo(
  article: Pick<
    Article,
    'youtube_video_ar' | 'youtube_title_ar' | 'youtube_video_en' | 'youtube_title_en'
  >,
  lang: Lang
): { videoId: string; title: string; videoLang: Lang } {
  if (lang === 'en') {
    const id = article.youtube_video_en || article.youtube_video_ar;
    return {
      videoId: id,
      title: article.youtube_title_en || article.youtube_title_ar || 'YouTube Explanation Video',
      videoLang: article.youtube_video_en ? 'en' : 'ar',
    };
  }
  const id = article.youtube_video_ar || article.youtube_video_en;
  return {
    videoId: id,
    title: article.youtube_title_ar || article.youtube_title_en || 'فيديو شرح من يوتيوب',
    videoLang: article.youtube_video_ar ? 'ar' : 'en',
  };
}

export const NAV_LABELS: Record<PageRoute, { ar: string; en: string }> = {
  home: { ar: 'الأخبار', en: 'News' },
  latest: { ar: 'الخط الزمني', en: 'Timeline' },
  gaming_news: { ar: 'أخبار الألعاب', en: 'All Games' },
  gta_vi: { ar: 'GTA VI', en: 'GTA VI' },
  gta_online: { ar: 'GTA Online', en: 'GTA Online' },
  red_dead: { ar: 'Red Dead', en: 'Red Dead' },
  rockstar_updates: { ar: 'روكستار', en: 'Rockstar' },
  rumors_leaks: { ar: 'الشائعات', en: 'Rumors' },
  about: { ar: 'عن الموقع', en: 'About' },
  contact: { ar: 'تواصل معنا', en: 'Contact' },
  account: { ar: 'حسابي', en: 'Account' },
  article: { ar: 'المقال', en: 'Article' },
  admin: { ar: 'الإدارة', en: 'Admin' },
};

export const ROUTE_META_TEXT: Partial<
  Record<PageRoute, { titleAr: string; subtitleAr: string; titleEn: string; subtitleEn: string }>
> = {
  latest: {
    titleAr: 'الخط الزمني للأخبار (2022 – اليوم)',
    subtitleAr: 'من تسريب سايبر ليك 2022 حتى أحدث أخبار روكستار والألعاب العالمية.',
    titleEn: 'News Timeline (2022 – Today)',
    subtitleEn: 'From the 2022 Cyber Leak through today’s Rockstar and global gaming news.',
  },
  gaming_news: {
    titleAr: '🎮 أخبار الألعاب العالمية',
    subtitleAr: 'أبرز أخبار PlayStation وXbox وNintendo وSteam وأهم الإصدارات الجديدة.',
    titleEn: '🎮 Global Gaming News',
    subtitleEn: 'Major PlayStation, Xbox, Nintendo, PC, and upcoming game releases.',
  },
  gta_vi: {
    titleAr: 'Grand Theft Auto VI',
    subtitleAr: 'كل ما تأكد رسمياً حول ولاية ليونيدا ومدينة فايس سيتي وتحديثات Take-Two Interactive.',
    titleEn: 'Grand Theft Auto VI',
    subtitleEn: 'Confirmed official announcements across Leonida, Vice City, and Take-Two Interactive disclosures.',
  },
  gta_online: {
    titleAr: 'GTA Online',
    subtitleAr: 'تحديثات المهام، الفعاليات الأسبوعية، وملاحظات Rockstar Newswire الرسمية.',
    titleEn: 'GTA Online',
    subtitleEn: 'Weekly events, seasonal operations, and official Rockstar Newswire patch notes.',
  },
  red_dead: {
    titleAr: 'Red Dead Redemption',
    subtitleAr: 'أخبار السلسلة، تحديثات Red Dead Online، والإعلانات الرسمية للمنصات الحديثة.',
    titleEn: 'Red Dead Redemption',
    subtitleEn: 'Frontier releases, Red Dead Online updates, and official Rockstar platform support.',
  },
  rockstar_updates: {
    titleAr: 'أخبار روكستار العامة',
    subtitleAr: 'الإعلانات المؤسسية، تقارير Take-Two Interactive، وتطورات استوديوهات Rockstar.',
    titleEn: 'Rockstar Studio Updates',
    subtitleEn: 'Corporate announcements, Take-Two earnings disclosures, and RAGE engineering updates.',
  },
  rumors_leaks: {
    titleAr: 'الشائعات والتسريبات وفحص الحقائق',
    subtitleAr: 'فحص موضوعي للتسريبات المتداولة وكشف الادعاءات الكاذبة دون خلطها بالأخبار الرسمية.',
    titleEn: 'Rumors, Leaks & Fact Checks',
    subtitleEn: 'Objective verification of circulating claims and scams without mixing rumors with official news.',
  },
};
