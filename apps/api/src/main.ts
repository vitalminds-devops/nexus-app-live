import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { loadEnv } from './config/env.js';

// Local development reads apps/api/.env; containers get real environment variables and have no such file.
if (existsSync('.env')) process.loadEnvFile('.env');
const env = loadEnv();
const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env));
configureApp(app, env);
await app.listen(env.port);
