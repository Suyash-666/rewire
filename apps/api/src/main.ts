import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(",").map((value) => value.trim()).filter(Boolean)
      : ["http://localhost:3000", "http://127.0.0.1:3000"],
  });

  app.enableShutdownHooks();

  await app.listen(3001);

  console.log("Rewire API running on http://localhost:3001");
}

bootstrap();
