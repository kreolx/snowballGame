import type { MissionEnvironmentId } from '../config/missions';
import { buildBirchGroveEnvironment } from './BirchGroveEnvironment';
import { buildCandyLandEnvironment } from './CandyLandEnvironment';
import { buildCloudKingdomEnvironment } from './CloudKingdomEnvironment';
import { buildCoveredBridgeEnvironment } from './CoveredBridgeEnvironment';
import { buildDinosaurParkEnvironment } from './DinosaurParkEnvironment';
import { buildFestivalTownEnvironment } from './FestivalTownEnvironment';
import { buildFrozenWaterfallEnvironment } from './FrozenWaterfallEnvironment';
import { buildForestClearingEnvironment } from './ForestClearingEnvironment';
import { buildFrozenLakeEnvironment } from './FrozenLakeEnvironment';
import { buildGeyserValleyEnvironment } from './GeyserValleyEnvironment';
import { buildHolidayTreeEnvironment } from './HolidayTreeEnvironment';
import { buildIceCastleEnvironment } from './IceCastleEnvironment';
import { buildIceCanyonEnvironment } from './IceCanyonEnvironment';
import { buildIceCaveEnvironment } from './IceCaveEnvironment';
import { buildLanternFestivalEnvironment } from './LanternFestivalEnvironment';
import { buildMountainTrailEnvironment } from './MountainTrailEnvironment';
import { buildMountainVillageEnvironment } from './MountainVillageEnvironment';
import { buildNorthernLightsEnvironment } from './NorthernLightsEnvironment';
import { buildOldMillEnvironment } from './OldMillEnvironment';
import { buildPolarNightEnvironment } from './PolarNightEnvironment';
import { buildSchoolYardEnvironment } from './SchoolYardEnvironment';
import { buildSnowFortressEnvironment } from './SnowFortressEnvironment';
import { buildSnowmanParadeEnvironment } from './SnowmanParadeEnvironment';
import { buildSnowyHarborEnvironment } from './SnowyHarborEnvironment';
import { buildSnowyParkEnvironment } from './SnowyParkEnvironment';
import { buildSnowyStationEnvironment } from './SnowyStationEnvironment';
import { buildSpaceObservatoryEnvironment } from './SpaceObservatoryEnvironment';
import { buildToyWorkshopEnvironment } from './ToyWorkshopEnvironment';
import { buildVillageStreetEnvironment } from './VillageStreetEnvironment';
import { buildWhaleIcebergEnvironment } from './WhaleIcebergEnvironment';
import { buildWinterMarketEnvironment } from './WinterMarketEnvironment';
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
  'frozen-waterfall': buildFrozenWaterfallEnvironment,
  'snowy-harbor': buildSnowyHarborEnvironment,
  'birch-grove': buildBirchGroveEnvironment,
  'geyser-valley': buildGeyserValleyEnvironment,
  'polar-night': buildPolarNightEnvironment,
  'ice-castle': buildIceCastleEnvironment,
  'snowy-station': buildSnowyStationEnvironment,
  'covered-bridge': buildCoveredBridgeEnvironment,
  'mountain-village': buildMountainVillageEnvironment,
  'old-mill': buildOldMillEnvironment,
  'winter-market': buildWinterMarketEnvironment,
  'candy-land': buildCandyLandEnvironment,
  'toy-workshop': buildToyWorkshopEnvironment,
  'snowman-parade': buildSnowmanParadeEnvironment,
  'lantern-festival': buildLanternFestivalEnvironment,
  'ice-cave': buildIceCaveEnvironment,
  'dinosaur-park': buildDinosaurParkEnvironment,
  'space-observatory': buildSpaceObservatoryEnvironment,
  'cloud-kingdom': buildCloudKingdomEnvironment,
  'whale-iceberg': buildWhaleIcebergEnvironment,
};
