-- CreateTable
CREATE TABLE "ApiProviderSetting" (
    "kind" TEXT NOT NULL PRIMARY KEY,
    "apiKey" TEXT,
    "baseUrl" TEXT,
    "model" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
