-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Meeting" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT,
    "originalFileName" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "fileMimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "duration" REAL,
    "transcriptionStart" REAL NOT NULL DEFAULT 0,
    "transcriptionEnd" REAL,
    "status" TEXT NOT NULL DEFAULT 'uploaded',
    "errorMessage" TEXT,
    "segmentsJson" TEXT NOT NULL DEFAULT '[]',
    "speakerMappingJson" TEXT NOT NULL DEFAULT '{}',
    "summary" TEXT,
    "minutes" TEXT,
    "actionItemsJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Meeting" ("actionItemsJson", "createdAt", "duration", "errorMessage", "fileMimeType", "fileName", "filePath", "fileSize", "id", "minutes", "originalFileName", "segmentsJson", "speakerMappingJson", "status", "summary", "title", "updatedAt") SELECT "actionItemsJson", "createdAt", "duration", "errorMessage", "fileMimeType", "fileName", "filePath", "fileSize", "id", "minutes", "originalFileName", "segmentsJson", "speakerMappingJson", "status", "summary", "title", "updatedAt" FROM "Meeting";
DROP TABLE "Meeting";
ALTER TABLE "new_Meeting" RENAME TO "Meeting";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
