export const FEATURE_TOUR_VERSION = '1.2.2';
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
    id: 'v122-welcome',
    badge: 'v1.2.2',
    title: 'Опростен мобилен интерфейс',
    description:
      'Тази версия улеснява работата от телефон: по-чиста горна лента, по-леки карти на клиентите и ново долно меню „Още“.',
    navigateTab: 'dashboard',
  },
  {
    id: 'v122-mobile-search',
    badge: 'Търсене',
    title: 'Едноредово търсене и филтри',
    description:
      'Филтрите на мобилен екран са прибрани зад бутона до търсачката, за да остава повече място за списъка с клиенти.',
    targetSelector: '[data-tour="customers-view-modes"]',
    navigateTab: 'customers',
  },
  {
    id: 'v122-compact-cards',
    badge: 'Карти',
    title: 'По-леки карти на клиентите',
    description:
      'На телефон се виждат само фирмата, етапът, последният контакт и бързият бутон за WhatsApp.',
    navigateTab: 'customers',
  },
  {
    id: 'v122-more-menu',
    badge: 'Меню',
    title: 'Ново долно меню „Още“',
    description:
      'Долната лента показва Табло, Клиенти, Календар и „Още“. Дневник, Задачи, Екипен чат, Обновяване, Тема и Настройки са събрани в чекмеджето.',
    navigateTab: 'dashboard',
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
