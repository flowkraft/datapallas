import * as jetpack from 'fs-jetpack';

import * as PATHS from '../utils/paths';

import helpers from './updater.helpers';
import { Updater } from '../../src/app/areas/electron-nodejs/updater';

// What a person made in the Canvas is still there after an update: the canvases, and each published dashboard with
// everything it needs to open.
describe('updater: canvases and published dashboards', function () {
  const OLD = `${PATHS.EXECUTABLE_DIR_PATH}/old/DataPallas`;
  const NEW = `${PATHS.EXECUTABLE_DIR_PATH}/new/DataPallas`;

  const SHIPPED_SETTINGS = `${PATHS.BKEND_REPORTING_FOLDER_PATH}/src/main/external-resources/template/config/burst/settings.xml`;

  // as they are in the old installation
  const MADE_IN_THE_CANVAS = {
    'db/agora.db': 'the canvases',
    'db/agora.db-wal': 'the last saves',
    'config/reports/sales/reporting.xml': '<documentburster><report/></documentburster>',
    'config/reports/sales/sales-script.groovy': '// the data of the widgets',
    'config/reports/sales/sales-chart-config.groovy': '// a chart',
    'config/reports/sales/sales-report-parameters-spec.groovy': '// the filters',
    'templates/reports/sales/sales-template.html': '<h1>Sales</h1>',
  };

  beforeEach(async () => {
    await jetpack.dirAsync(PATHS.EXECUTABLE_DIR_PATH, { empty: true });

    await jetpack.writeAsync(`${OLD}/DataPallas.exe`, '');
    await jetpack.copyAsync(SHIPPED_SETTINGS, `${OLD}/config/burst/settings.xml`);
    await jetpack.dirAsync(`${OLD}/scripts/burst`);
    await jetpack.dirAsync(`${OLD}/templates`);
    await jetpack.copyAsync(SHIPPED_SETTINGS, `${NEW}/config/burst/settings.xml`);
    await jetpack.copyAsync(SHIPPED_SETTINGS, `${NEW}/config/_defaults/settings.xml`);
    await jetpack.dirAsync(`${NEW}/config/reports`);
  });

  async function update() {
    const updater = new Updater(NEW);

    const updateInfo = helpers._getInitialUpdateInfo(OLD, false);
    updateInfo.mode = 'migrate-copy';
    await updater.fillUpdateInfo(updateInfo);
    expect(updateInfo.errorMsg).toBeFalsy();

    await updater.doUpdate(updateInfo);
  }

  it('come along whole', async function () {
    const settings = (await jetpack.readAsync(SHIPPED_SETTINGS)).replace(
      /<template>[^<]*<\/template>/,
      '<template>Sales</template>',
    );
    await jetpack.writeAsync(`${OLD}/config/reports/sales/settings.xml`, settings);
    for (const [file, content] of Object.entries(MADE_IN_THE_CANVAS))
      await jetpack.writeAsync(`${OLD}/${file}`, content);

    await update();

    for (const [file, content] of Object.entries(MADE_IN_THE_CANVAS))
      expect(await jetpack.readAsync(`${NEW}/${file}`))
        .withContext(file)
        .toBe(content);
    expect(await jetpack.readAsync(`${NEW}/config/reports/sales/settings.xml`)).toContain(
      '<template>Sales</template>',
    );
  });

  it('an installation that has none of them updates too', async function () {
    await update();

    expect(await jetpack.existsAsync(`${NEW}/db/agora.db`)).toBeFalse();
    expect(await jetpack.listAsync(`${NEW}/config/reports`)).toEqual([]);
  });
});
