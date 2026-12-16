import { Module } from '@nestjs/common';
import { loadVerifiConfig, VERIFI_CONFIG } from './verifi.config.js';

/** VERIFI_CONFIG for the VeriFi modules. Built while the app starts, so an invalid VERIFI_* value stops the API before it listens. */
@Module({
  providers: [{ provide: VERIFI_CONFIG, useFactory: () => loadVerifiConfig() }],
  exports: [VERIFI_CONFIG],
})
export class VerifiConfigModule {}
