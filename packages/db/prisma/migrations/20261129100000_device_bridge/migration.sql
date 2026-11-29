-- AlterEnum
ALTER TYPE "DeviceMode" ADD VALUE 'BRIDGE';

-- AlterTable
ALTER TABLE "Device" ADD COLUMN     "bridgeToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Device_bridgeToken_key" ON "Device"("bridgeToken");
