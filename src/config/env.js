import dotenv from "dotenv";
dotenv.config();
export const env = {
    NODE_ENV: process.env.NODE_ENV ?? 'development',
    PORT: Number(process.env.PORT ?? 3000),
    JWT_SECRET: process.env.JWT_SECRET ?? 'unsafe_dev_secret',
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN ?? '12h',
    CORS_ORIGIN: process.env.CORS_ORIGIN ?? '*',
};
