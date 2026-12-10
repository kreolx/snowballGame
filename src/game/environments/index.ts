import type { MissionEnvironmentId } from '../config/missions';
import { buildFestivalTownEnvironment } from './FestivalTownEnvironment';
import { buildForestClearingEnvironment } from './ForestClearingEnvironment';
import { buildFrozenLakeEnvironment } from './FrozenLakeEnvironment';
import { buildHolidayTreeEnvironment } from './HolidayTreeEnvironment';
import { buildIceCanyonEnvironment } from './IceCanyonEnvironment';
import { buildMountainTrailEnvironment } from './MountainTrailEnvironment';
import { buildNorthernLightsEnvironment } from './NorthernLightsEnvironment';
import { buildSchoolYardEnvironment } from './SchoolYardEnvironment';
import { buildSnowFortressEnvironment } from './SnowFortressEnvironment';
import { buildSnowyParkEnvironment } from './SnowyParkEnvironment';
import { buildVillageStreetEnvironment } from './VillageStreetEnvironment';
import type { EnvironmentFactory } from './types';

export const ENVIRONMENT_FACTORIES: Record<Exclude<MissionEnvironmentId, 'winter-yard'>, EnvironmentFactory> = {
  'snowy-park': buildSnowyParkEnvironment,
  'school-yard': buildSchoolYardEnvironment,
  'forest-clearing': buildForestClearingEnvironment,
  'frozen-lake': buildFrozenLakeEnvironment,
  'mountain-trail': buildMountainTrailEnvironment,
  'holiday-tree': buildHolidayTreeEnvironment,
  'snow-fortress': buildSnowFortressEnvironment,
  'village-street': buildVillageStreetEnvironment,
  'northern-lights': buildNorthernLightsEnvironment,
  'ice-canyon': buildIceCanyonEnvironment,
  'festival-town': buildFestivalTownEnvironment,
};
