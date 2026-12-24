export const FEATURE_TOUR_VERSION = '1.2.1-ui-tour';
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
    id: 'welcome',
    badge: 'Ново',
    title: 'Добре дошли в новия интерфейс на F CRM',
    description:
      'F CRM е обновен с модерни карти, плавни анимации, интерактивни графики и нов изглед „Таблица“. Нека разгледаме новостите в кратка обиколка.',
    navigateTab: 'dashboard',
  },
  {
    id: 'chrome-tabs',
    badge: 'Раздели',
    title: 'Раздели в стил Chrome',
    description:
      'Горната лента вече е в сив тон, а само активният раздел е бял. Можете да държите отворени няколко клиента и секции едновременно за бързо превключване.',
    targetSelector: '[data-tour="workspace-tabs"]',
    navigateTab: 'dashboard',
  },
  {
    id: 'dashboard-charts',
    badge: 'Анализ',
    title: 'Живи графики по етапи и държави',
    description:
      'Виждайте броя активни клиенти по етап и най-активните държави в реално време. Натиснете върху стълб, за да преминете директно към списъка.',
    targetSelector: '[data-tour="dashboard-charts"]',
    navigateTab: 'dashboard',
  },
  {
    id: 'customers-table',
    badge: 'Таблица',
    title: 'Нов изглед „Таблица“ и статус „Пасивен“',
    description:
      'До „Списък“ и „Табло“ вече има сортируема таблица с избор на видими колони. Клиентите в изчакване можете да преместите в статус „Пасивен“ с напомняне.',
    targetSelector: '[data-tour="customers-view-modes"]',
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
