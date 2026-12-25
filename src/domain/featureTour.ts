export const FEATURE_TOUR_VERSION = '1.2.3';
export const FEATURE_TOUR_STORAGE_KEY = 'fcrm_feature_tour_seen_version';

export type TourTargetTab = 'dashboard' | 'customers' | 'settings';

export interface FeatureTourStep {
  id: string;
  badge: string;
  title: string;
  description: string;
  targetSelector?: string;
  navigateTab?: TourTargetTab;
}

export const FEATURE_TOUR_STEPS: FeatureTourStep[] = [
  {
    id: 'v123-zebra-rows',
    badge: 'v1.2.3',
    title: 'Тънки зебра редове и цветна линия',
    description:
      'Списъкът с клиенти е по-компактен, с редуващи се светли нюанси и цветна линия по етап вляво за бързо разпознаване.',
    navigateTab: 'customers',
  },
  {
    id: 'v123-aligned-columns',
    badge: 'Колони',
    title: 'Фиксирани колони и бързо обаждане',
    description:
      'Фирма, Държава, Етап, Контакт и бутоните за WhatsApp и обаждане стоят подравнени на всеки ред.',
    navigateTab: 'customers',
  },
  {
    id: 'v123-compact-tabs',
    badge: 'Раздели',
    title: 'По-изчистени раздели на клиента',
    description:
      'Отпред са Обобщение, Бележки, Файлове/Оферти и Задачи; Оферти, Проекти, Цени и PDF и Логистика са в меню „Други“.',
    navigateTab: 'customers',
  },
];

export function hasSeenFeatureTour(version: string = FEATURE_TOUR_VERSION): boolean {
  try {
    return localStorage.getItem(FEATURE_TOUR_STORAGE_KEY) === version;
  } catch {
    return true;
  }
}

export function markFeatureTourSeen(version: string = FEATURE_TOUR_VERSION): void {
  try {
    localStorage.setItem(FEATURE_TOUR_STORAGE_KEY, version);
  } catch {
    // Ignore storage errors
  }
}
