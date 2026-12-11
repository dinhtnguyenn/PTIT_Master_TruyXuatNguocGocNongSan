import { Injectable, BadRequestException, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ethers } from 'ethers';
import { PrismaService } from '../prisma.service';
import { ConfigService } from '../config/config.service';
import { UploadService } from '../upload/upload.service';
import { computeSha256 } from '../hash.util';
import { extractCidFromUrl } from '../upload/ipfs.util';
import { CreateProducerBatchDto } from './dto/create-producer-batch.dto';
import { InspectBatchDto } from './dto/inspect-batch.dto';
import { TransportBatchDto } from './dto/transport-batch.dto';
import { DistributeBatchDto } from './dto/distribute-batch.dto';

const SUPPLY_CHAIN_READ_ABI = [
  {
    inputs: [{ internalType: 'string', name: 'batchId', type: 'string' }],
    name: 'exists',
    outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'string', name: 'batchId', type: 'string' }],
    name: 'getBatchProof',
    outputs: [
      {
        components: [
          { internalType: 'string', name: 'batchId', type: 'string' },
          { internalType: 'string', name: 'productName', type: 'string' },
          { internalType: 'uint8', name: 'currentStage', type: 'uint8' },
          {
            components: [
              { internalType: 'bytes32', name: 'dataHash', type: 'bytes32' },
              { internalType: 'address', name: 'signer', type: 'address' },
              { internalType: 'uint256', name: 'timestamp', type: 'uint256' },
            ],
            internalType: 'struct SupplyChainProof.StepProof',
            name: 'production',
            type: 'tuple',
          },
          {
            components: [
              { internalType: 'bytes32', name: 'dataHash', type: 'bytes32' },
              { internalType: 'address', name: 'signer', type: 'address' },
              { internalType: 'uint256', name: 'timestamp', type: 'uint256' },
            ],
            internalType: 'struct SupplyChainProof.StepProof',
            name: 'inspection',
            type: 'tuple',
          },
          {
            components: [
              { internalType: 'bytes32', name: 'dataHash', type: 'bytes32' },
              { internalType: 'address', name: 'signer', type: 'address' },
              { internalType: 'uint256', name: 'timestamp', type: 'uint256' },
            ],
            internalType: 'struct SupplyChainProof.StepProof',
            name: 'logistics',
            type: 'tuple',
          },
          {
            components: [
              { internalType: 'bytes32', name: 'dataHash', type: 'bytes32' },
              { internalType: 'address', name: 'signer', type: 'address' },
              { internalType: 'uint256', name: 'timestamp', type: 'uint256' },
            ],
            internalType: 'struct SupplyChainProof.StepProof',
            name: 'distribution',
            type: 'tuple',
          },
        ],
        internalType: 'struct SupplyChainProof.BatchInfo',
        name: '',
        type: 'tuple',
      },
    ],
    stateMutability: 'view',
    type: 'function',
  },
];

const STAGE_ENUM_TO_DB = ['CREATED', 'INSPECTED', 'IN_TRANSIT', 'DELIVERED'];
const STAGE_NAMES = [
  '1. Đã sản xuất',
  '2. Đã kiểm định',
  '3. Đang vận chuyển',
  '4. Đã phân phối',
];

@Injectable()
export class BatchesService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private uploadService: UploadService,
  ) {}

  async onModuleInit() {
    // Dọn dẹp các lô hàng TEST bị lưu dở trước đó khi giao dịch Blockchain thất bại (producerTxHash = null)
    try {
      await this.prisma.batch.deleteMany({
        where: {
          batchId: { in: ['BATCH-2026-4503', 'BATCH-2026-7103', 'BATCH-2026-5366'] },
          producerTxHash: null,
        },
      });
    } catch (e) {}
  }

  private checkPermission(user: any, requiredRole: string): boolean {
    if (!user || user.status !== 'APPROVED') return false;
    if (user.role === requiredRole || user.role === 'ADMIN') return true;
    if (Array.isArray(user.roles)) {
      if (user.roles.includes(requiredRole) || user.roles.includes('ADMIN')) return true;
    }
    return false;
  }

  // 1. PRODUCER: Kiểm tra hợp lệ & tính mã băm (KHÔNG ghi CSDL)
  async prepareProducer(dto: CreateProducerBatchDto) {
    const wallet = dto.producerWallet.toLowerCase();
    const user = await this.prisma.userAccount.findUnique({
      where: { walletAddress: wallet },
    });
    if (!this.checkPermission(user, 'PRODUCER')) {
      throw new BadRequestException('Ví chưa được phê duyệt với vai trò Đơn vị Sản xuất!');
    }

    const existing = await this.prisma.batch.findUnique({
      where: { batchId: dto.batchId },
    });
    if (existing) {
      throw new BadRequestException(`Mã lô hàng '${dto.batchId}' đã tồn tại!`);
    }

    let finalProductCid = dto.productImageCid?.trim() || '';
    if (!finalProductCid && dto.productImageUrl?.trim()) {
      const cidRes = await this.fetchImageCidViaApi(dto.productImageUrl);
      finalProductCid = cidRes.cid || extractCidFromUrl(dto.productImageUrl) || '';
    }

    const payload = {
      batchId: dto.batchId,
      productName: dto.productName,
      category: dto.category,
      quantity: dto.quantity,
      weight: dto.weight,
      seedOrigin: dto.seedOrigin,
      farmingSupplies: dto.farmingSupplies,
      productionLocation: dto.productionLocation,
      cultivationStartDate: dto.cultivationStartDate,
      harvestDate: dto.harvestDate,
      productImageUrl: dto.productImageUrl || '',
      productImageCid: finalProductCid,
      producerWallet: wallet,
    };

    const dataHash = computeSha256(payload);
    return { dataHash, wallet };
  }

  // 1. PRODUCER: Lưu lô sản phẩm sau khi đã xác thực (và ký Blockchain thành công)
  async recordProducer(dto: CreateProducerBatchDto) {
    const { dataHash, wallet } = await this.prepareProducer(dto);

    const batch = await this.prisma.batch.create({
      data: {
        batchId: dto.batchId,
        productName: dto.productName,
        category: dto.category,
        quantity: dto.quantity,
        weight: dto.weight,
        seedOrigin: dto.seedOrigin,
        farmingSupplies: dto.farmingSupplies,
        productionLocation: dto.productionLocation,
        cultivationStartDate: new Date(dto.cultivationStartDate),
        harvestDate: new Date(dto.harvestDate),
        productImageUrl: dto.productImageUrl,
        producerDataHash: dataHash,
        producerTxHash: dto.producerTxHash || null,
        producerWallet: wallet,
        stage: 'CREATED',
        createdByAddress: wallet,
      },
    });

    return {
      batch,
      dataHash,
    };
  }

  // 2. INSPECTOR: Kiểm tra hợp lệ & tính mã băm (KHÔNG ghi CSDL)
  async prepareInspector(dto: InspectBatchDto) {
    const wallet = dto.inspectorWallet.toLowerCase();
    const user = await this.prisma.userAccount.findUnique({
      where: { walletAddress: wallet },
    });
    if (!this.checkPermission(user, 'INSPECTOR')) {
      throw new BadRequestException('Ví chưa được phê duyệt với vai trò Đơn vị Kiểm định!');
    }

    const batch = await this.prisma.batch.findUnique({
      where: { batchId: dto.batchId },
    });
    if (!batch) {
      throw new NotFoundException(`Không tìm thấy mã lô hàng '${dto.batchId}'!`);
    }
    if (batch.stage !== 'CREATED') {
      throw new BadRequestException(`Lô hàng không ở trạng thái hợp lệ để kiểm định!`);
    }

    let finalCertCid = dto.certImageCid?.trim() || '';
    if (!finalCertCid && dto.certImageUrl?.trim()) {
      const cidRes = await this.fetchImageCidViaApi(dto.certImageUrl);
      finalCertCid = cidRes.cid || extractCidFromUrl(dto.certImageUrl) || '';
    }

    const payload = {
      batchId: dto.batchId,
      inspectionResult: dto.inspectionResult,
      inspectionCriteria: dto.inspectionCriteria,
      certificateCode: dto.certificateCode,
      certificateType: dto.certificateType,
      issuingAuthority: dto.issuingAuthority,
      issuedDate: dto.issuedDate,
      expiryDate: dto.expiryDate,
      certImageUrl: dto.certImageUrl || '',
      certImageCid: finalCertCid,
      inspectorWallet: wallet,
    };

    const dataHash = computeSha256(payload);
    return { dataHash, wallet };
  }

  // 2. INSPECTOR: Ghi nhận kiểm định
  async recordInspector(dto: InspectBatchDto) {
    const { dataHash, wallet } = await this.prepareInspector(dto);

    const updated = await this.prisma.batch.update({
      where: { batchId: dto.batchId },
      data: {
        inspectionResult: dto.inspectionResult,
        inspectionCriteria: dto.inspectionCriteria,
        certificateCode: dto.certificateCode,
        certificateType: dto.certificateType,
        issuingAuthority: dto.issuingAuthority,
        issuedDate: new Date(dto.issuedDate),
        expiryDate: new Date(dto.expiryDate),
        certImageUrl: dto.certImageUrl,
        inspectorDataHash: dataHash,
        inspectorTxHash: dto.inspectorTxHash || null,
        inspectorWallet: wallet,
        stage: 'INSPECTED',
      },
    });

    return {
      batch: updated,
      dataHash,
    };
  }

  // 3. LOGISTICS: Kiểm tra hợp lệ & tính mã băm (KHÔNG ghi CSDL)
  async prepareLogistics(dto: TransportBatchDto) {
    const wallet = dto.logisticsWallet.toLowerCase();
    const user = await this.prisma.userAccount.findUnique({
      where: { walletAddress: wallet },
    });
    if (!this.checkPermission(user, 'LOGISTICS')) {
      throw new BadRequestException('Ví chưa được phê duyệt với vai trò Đơn vị Vận chuyển!');
    }

    const batch = await this.prisma.batch.findUnique({
      where: { batchId: dto.batchId },
    });
    if (!batch) {
      throw new NotFoundException(`Không tìm thấy mã lô hàng '${dto.batchId}'!`);
    }
    if (batch.stage !== 'INSPECTED') {
      throw new BadRequestException(`Lô hàng chưa hoàn tất kiểm định!`);
    }

    if (dto.transporterType === 'Tổ chức' && !dto.shippingCode?.trim()) {
      throw new BadRequestException('Mã vận chuyển không được để trống đối với Đơn vị vận chuyển là Tổ chức!');
    }

    const finalShippingCode = dto.transporterType === 'Cá nhân' ? '' : (dto.shippingCode?.trim() || '');

    const payload = {
      batchId: dto.batchId,
      transporterName: dto.transporterName,
      transporterContact: dto.transporterContact,
      transporterType: dto.transporterType,
      shippingCode: finalShippingCode,
      originLocation: dto.originLocation,
      destLocation: dto.destLocation,
      departureTime: dto.departureTime,
      completionTime: dto.completionTime,
      temperature: dto.temperature,
      humidity: dto.humidity,
      storageNotes: dto.storageNotes || '',
      logisticsWallet: wallet,
    };

    const dataHash = computeSha256(payload);
    return { dataHash, wallet };
  }

  // 3. LOGISTICS: Ghi nhận vận chuyển
  async recordLogistics(dto: TransportBatchDto) {
    const { dataHash, wallet } = await this.prepareLogistics(dto);

    const updated = await this.prisma.batch.update({
      where: { batchId: dto.batchId },
      data: {
        transporterName: dto.transporterName,
        transporterContact: dto.transporterContact,
        transporterType: dto.transporterType,
        shippingCode: dto.transporterType === 'Cá nhân' ? null : (dto.shippingCode?.trim() || null),
        originLocation: dto.originLocation,
        destLocation: dto.destLocation,
        departureTime: new Date(dto.departureTime),
        completionTime: new Date(dto.completionTime),
        temperature: dto.temperature,
        humidity: dto.humidity,
        storageNotes: dto.storageNotes,
        logisticsDataHash: dataHash,
        logisticsTxHash: dto.logisticsTxHash || null,
        logisticsWallet: wallet,
        stage: 'IN_TRANSIT',
      },
    });

    return {
      batch: updated,
      dataHash,
    };
  }

  // 4. DISTRIBUTOR: Kiểm tra hợp lệ & tính mã băm (KHÔNG ghi CSDL)
  async prepareDistributor(dto: DistributeBatchDto) {
    const wallet = dto.distributorWallet.toLowerCase();
    const user = await this.prisma.userAccount.findUnique({
      where: { walletAddress: wallet },
    });
    if (!this.checkPermission(user, 'DISTRIBUTOR')) {
      throw new BadRequestException('Ví chưa được phê duyệt với vai trò Đơn vị Phân phối!');
    }

    const batch = await this.prisma.batch.findUnique({
      where: { batchId: dto.batchId },
    });
    if (!batch) {
      throw new NotFoundException(`Không tìm thấy mã lô hàng '${dto.batchId}'!`);
    }
    if (batch.stage !== 'IN_TRANSIT') {
      throw new BadRequestException(`Lô hàng chưa được vận chuyển!`);
    }

    const payload = {
      batchId: dto.batchId,
      distributorName: dto.distributorName,
      distributorContact: dto.distributorContact,
      distributorType: dto.distributorType,
      receivedTime: dto.receivedTime,
      actualQuantity: dto.actualQuantity,
      actualWeight: dto.actualWeight,
      receiptNotes: dto.receiptNotes || '',
      distributorWallet: wallet,
    };

    const dataHash = computeSha256(payload);
    return { dataHash, wallet };
  }

  // 4. DISTRIBUTOR: Ghi nhận phân phối
  async recordDistributor(dto: DistributeBatchDto) {
    const { dataHash, wallet } = await this.prepareDistributor(dto);

    const updated = await this.prisma.batch.update({
      where: { batchId: dto.batchId },
      data: {
        distributorName: dto.distributorName,
        distributorContact: dto.distributorContact,
        distributorType: dto.distributorType,
        receivedTime: new Date(dto.receivedTime),
        actualQuantity: dto.actualQuantity,
        actualWeight: dto.actualWeight,
        receiptNotes: dto.receiptNotes,
        distributorDataHash: dataHash,
        distributorTxHash: dto.distributorTxHash || null,
        distributorWallet: wallet,
        stage: 'DELIVERED',
      },
    });

    return {
      batch: updated,
      dataHash,
    };
  }

  // Cập nhật txHash sau khi người dùng ký giao dịch trên MetaMask
  async updateTxHash(batchId: string, stage: string, txHash: string) {
    const data: any = {};
    if (stage === 'CREATED') data.producerTxHash = txHash;
    if (stage === 'INSPECTED') data.inspectorTxHash = txHash;
    if (stage === 'IN_TRANSIT') data.logisticsTxHash = txHash;
    if (stage === 'DELIVERED') data.distributorTxHash = txHash;

    return this.prisma.batch.update({
      where: { batchId },
      data,
    });
  }

  async findAll(stage?: string) {
    const where: any = {};
    if (stage) where.stage = stage;
    return this.prisma.batch.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: { creator: true },
    });
  }

  async findByBatchId(batchId: string) {
    const batch = await this.prisma.batch.findUnique({
      where: { batchId },
      include: { creator: true },
    });
    if (!batch) {
      throw new NotFoundException(`Không tìm thấy mã lô hàng '${batchId}'!`);
    }
    return batch;
  }

  private cleanScannedBatchId(rawBatchId: string): string {
    let cleanId = (rawBatchId || '').trim();
    if (cleanId.includes('/trace/')) {
      const parts = cleanId.split('/trace/');
      if (parts[1]) cleanId = parts[1].split('?')[0].split('#')[0].trim();
    }
    try {
      cleanId = decodeURIComponent(cleanId).trim();
    } catch {
      cleanId = cleanId.trim();
    }
    return cleanId;
  }

  private getDateCandidates(dateVal?: Date | string | null): string[] {
    if (!dateVal) return [''];
    const d = dateVal instanceof Date ? dateVal : new Date(dateVal);
    if (isNaN(d.getTime())) return [''];
    const pad = (n: number) => String(n).padStart(2, '0');
    const localYmd = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const utcYmd = d.toISOString().slice(0, 10);
    return Array.from(new Set([utcYmd, localYmd, d.toISOString()]));
  }

  private getDateTimeCandidates(dateVal?: Date | string | null): string[] {
    if (!dateVal) return [''];
    const d = dateVal instanceof Date ? dateVal : new Date(dateVal);
    if (isNaN(d.getTime())) return [''];
    const pad = (n: number) => String(n).padStart(2, '0');
    const localYmdHm = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const utcYmdHm = d.toISOString().slice(0, 16);
    const vnYmdHm = new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 16);
    return Array.from(new Set([localYmdHm, utcYmdHm, vnYmdHm, d.toISOString()]));
  }

  private async fetchImageCidViaApi(imageUrl?: string | null): Promise<{
    cid: string | null;
    error?: string;
  }> {
    const trimmed = (imageUrl || '').trim();
    if (!trimmed) {
      return { cid: '' };
    }

    const port = process.env.PORT || 4000;
    try {
      const res = await fetch(
        `http://127.0.0.1:${port}/api/upload/cid?url=${encodeURIComponent(trimmed)}`,
      );
      if (res.ok) {
        const data: any = await res.json();
        return { cid: data?.cid ?? null, error: data?.error };
      }
    } catch {
      // Fallback sang UploadService trực tiếp nếu HTTP server chưa bind cổng
    }

    return this.uploadService.getCidFromImageUrl(trimmed);
  }

  private matchesAnyPayloadHash(expectedHash: string, payloads: Record<string, any>[]): boolean {
    const target = expectedHash.toLowerCase();
    return payloads.some((payload) => computeSha256(payload).toLowerCase() === target);
  }

  private async readOnChainBatchProof(batchId: string): Promise<{
    rpcReachable: boolean;
    existsOnChain: boolean;
    onChainProof: any | null;
  }> {
    const contractAddress =
      (await this.configService.get('CONTRACT_ADDRESS')) ||
      process.env.CONTRACT_ADDRESS ||
      '0x68Af0988167fddD7Eb5CE70485EA41f3A4a582a6';
    const configuredRpc =
      (await this.configService.get('RPC_URL')) ||
      process.env.RPC_URL ||
      'https://polygon-amoy.drpc.org';

    const rpcCandidates = Array.from(
      new Set(
        [
          configuredRpc,
          'https://polygon-amoy-bor-rpc.publicnode.com',
          'https://polygon-amoy.drpc.org',
          'https://rpc-amoy.polygon.technology',
        ].filter(Boolean),
      ),
    );

    const withTimeout = <T>(promise: Promise<T>, ms = 6000): Promise<T> =>
      Promise.race([
        promise,
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error('RPC timeout')), ms)),
      ]);

    let anyReachable = false;

    for (const rpcUrl of rpcCandidates) {
      try {
        const provider = new ethers.JsonRpcProvider(rpcUrl);
        const contract = new ethers.Contract(contractAddress, SUPPLY_CHAIN_READ_ABI, provider);
        const existsOnChain: boolean = await withTimeout(contract.exists(batchId));
        anyReachable = true;

        if (!existsOnChain) {
          // Tiếp tục thử 1-2 node dự phòng phòng trường hợp node hiện tại trễ block
          continue;
        }

        const onChainProof = await withTimeout(contract.getBatchProof(batchId));
        return { rpcReachable: true, existsOnChain: true, onChainProof };
      } catch {
        // Thử RPC tiếp theo nếu lỗi kết nối / timeout
      }
    }

    return {
      rpcReachable: anyReachable,
      existsOnChain: false,
      onChainProof: null,
    };
  }

  private verifyStageIntegrity(
    stageLabel: string,
    stepProof: any,
    dbHash: string | null | undefined,
    dbWallet: string | null | undefined,
    candidatePayloads: Record<string, any>[],
  ): string | null {
    const onChainHash = String(stepProof?.dataHash || '');
    const onChainSigner = String(stepProof?.signer || '');

    if (!onChainHash || onChainHash.toLowerCase() === ethers.ZeroHash.toLowerCase()) {
      return `Thiếu mã băm (dataHash) hợp lệ trên Blockchain tại giai đoạn ${stageLabel}.`;
    }
    if (!dbHash || dbHash.toLowerCase() !== onChainHash.toLowerCase()) {
      return `Mã băm dữ liệu (dataHash) trong Cơ sở dữ liệu không khớp với Blockchain tại giai đoạn ${stageLabel}.`;
    }
    if (!dbWallet || dbWallet.toLowerCase() !== onChainSigner.toLowerCase()) {
      return `Địa chỉ ví thực hiện không khớp với chữ ký trên Blockchain tại giai đoạn ${stageLabel}.`;
    }
    if (!this.matchesAnyPayloadHash(onChainHash, candidatePayloads)) {
      return `Dữ liệu chi tiết tại giai đoạn ${stageLabel} đã bị thay đổi hoặc không khớp với mã băm (dataHash) trên Blockchain.`;
    }
    return null;
  }

  async verifyBatch(rawBatchId: string, targetRole?: string) {
    const cleanId = this.cleanScannedBatchId(rawBatchId);
    if (!cleanId) {
      return {
        verified: false,
        error: 'Mã lô hàng hoặc mã QR không hợp lệ.',
      };
    }

    const [dbBatch, chainRes] = await Promise.all([
      this.prisma.batch.findUnique({
        where: { batchId: cleanId },
        include: { creator: true },
      }),
      this.readOnChainBatchProof(cleanId),
    ]);

    if (!chainRes.rpcReachable) {
      return {
        verified: false,
        error: 'Không thể kết nối mạng Blockchain để xác thực tính toàn vẹn của lô hàng. Vui lòng thử lại sau.',
      };
    }

    if (!chainRes.existsOnChain || !chainRes.onChainProof) {
      return {
        verified: false,
        error: `Lô hàng '${cleanId}' chưa được lưu trên Blockchain. Vui lòng kiểm tra lại mã QR hoặc yêu cầu Nhà sản xuất hoàn tất việc ký và ghi nhận lô hàng.`,
      };
    }

    if (!dbBatch) {
      return {
        verified: false,
        error: `Không tìm thấy dữ liệu lô hàng '${cleanId}' trong Cơ sở dữ liệu hệ thống.`,
      };
    }

    const proof = chainRes.onChainProof;
    const stageNum = Number(proof.currentStage);
    const expectedDbStage = STAGE_ENUM_TO_DB[stageNum];
    const stageText = STAGE_NAMES[stageNum] || 'Chưa xác định';

    if (!expectedDbStage || dbBatch.stage !== expectedDbStage) {
      return {
        verified: false,
        currentStage: stageNum,
        error: `Trạng thái giai đoạn của lô hàng '${cleanId}' không khớp giữa Cơ sở dữ liệu (${dbBatch.stage}) và Blockchain (${expectedDbStage || stageNum}).`,
      };
    }

    if (dbBatch.productName !== proof.productName) {
      return {
        verified: false,
        currentStage: stageNum,
        error: `Tên sản phẩm của lô hàng '${cleanId}' trong Cơ sở dữ liệu không khớp với dữ liệu trên Blockchain.`,
      };
    }

    // 1. Đối soát dataHash giai đoạn Sản xuất (Producer) - lấy CID ảnh qua API từ file ảnh thực tế
    const productCidRes = await this.fetchImageCidViaApi(dbBatch.productImageUrl);
    if (productCidRes.cid === null) {
      return {
        verified: false,
        currentStage: stageNum,
        error: productCidRes.error || 'Không thể lấy mã CID từ ảnh nông sản để xác thực toàn vẹn dữ liệu.',
      };
    }
    const finalProductCid = productCidRes.cid;

    const producerPayloads: Record<string, any>[] = [];
    for (const cultivationStartDate of this.getDateCandidates(dbBatch.cultivationStartDate)) {
      for (const harvestDate of this.getDateCandidates(dbBatch.harvestDate)) {
        producerPayloads.push({
          batchId: dbBatch.batchId,
          productName: dbBatch.productName,
          category: dbBatch.category,
          quantity: dbBatch.quantity,
          weight: dbBatch.weight,
          seedOrigin: dbBatch.seedOrigin,
          farmingSupplies: dbBatch.farmingSupplies,
          productionLocation: dbBatch.productionLocation,
          cultivationStartDate,
          harvestDate,
          productImageUrl: dbBatch.productImageUrl || '',
          productImageCid: finalProductCid,
          producerWallet: (dbBatch.producerWallet || '').toLowerCase(),
        });
      }
    }
    const producerErr = this.verifyStageIntegrity(
      '1. Sản xuất',
      proof.production,
      dbBatch.producerDataHash,
      dbBatch.producerWallet,
      producerPayloads,
    );
    if (producerErr) {
      return { verified: false, currentStage: stageNum, error: producerErr };
    }

    // 2. Đối soát dataHash giai đoạn Kiểm định (Inspector) - lấy CID ảnh chứng nhận qua API
    let finalCertCid = '';
    if (stageNum >= 1) {
      const certCidRes = await this.fetchImageCidViaApi(dbBatch.certImageUrl);
      if (certCidRes.cid === null) {
        return {
          verified: false,
          currentStage: stageNum,
          error: certCidRes.error || 'Không thể lấy mã CID từ ảnh chứng nhận kiểm định để xác thực toàn vẹn dữ liệu.',
        };
      }
      finalCertCid = certCidRes.cid;

      const inspectorPayloads: Record<string, any>[] = [];
      for (const issuedDate of this.getDateCandidates(dbBatch.issuedDate)) {
        for (const expiryDate of this.getDateCandidates(dbBatch.expiryDate)) {
          inspectorPayloads.push({
            batchId: dbBatch.batchId,
            inspectionResult: dbBatch.inspectionResult,
            inspectionCriteria: dbBatch.inspectionCriteria,
            certificateCode: dbBatch.certificateCode,
            certificateType: dbBatch.certificateType,
            issuingAuthority: dbBatch.issuingAuthority,
            issuedDate,
            expiryDate,
            certImageUrl: dbBatch.certImageUrl || '',
            certImageCid: finalCertCid,
            inspectorWallet: (dbBatch.inspectorWallet || '').toLowerCase(),
          });
        }
      }
      const inspectorErr = this.verifyStageIntegrity(
        '2. Kiểm định',
        proof.inspection,
        dbBatch.inspectorDataHash,
        dbBatch.inspectorWallet,
        inspectorPayloads,
      );
      if (inspectorErr) {
        return { verified: false, currentStage: stageNum, error: inspectorErr };
      }
    }

    // 3. Đối soát dataHash giai đoạn Vận chuyển (Logistics)
    if (stageNum >= 2) {
      const logisticsPayloads: Record<string, any>[] = [];
      const finalShippingCode = dbBatch.transporterType === 'Cá nhân' ? '' : (dbBatch.shippingCode?.trim() || '');
      for (const departureTime of this.getDateTimeCandidates(dbBatch.departureTime)) {
        for (const completionTime of this.getDateTimeCandidates(dbBatch.completionTime)) {
          logisticsPayloads.push({
            batchId: dbBatch.batchId,
            transporterName: dbBatch.transporterName,
            transporterContact: dbBatch.transporterContact,
            transporterType: dbBatch.transporterType,
            shippingCode: finalShippingCode,
            originLocation: dbBatch.originLocation,
            destLocation: dbBatch.destLocation,
            departureTime,
            completionTime,
            temperature: dbBatch.temperature,
            humidity: dbBatch.humidity,
            storageNotes: dbBatch.storageNotes || '',
            logisticsWallet: (dbBatch.logisticsWallet || '').toLowerCase(),
          });
        }
      }
      const logisticsErr = this.verifyStageIntegrity(
        '3. Vận chuyển',
        proof.logistics,
        dbBatch.logisticsDataHash,
        dbBatch.logisticsWallet,
        logisticsPayloads,
      );
      if (logisticsErr) {
        return { verified: false, currentStage: stageNum, error: logisticsErr };
      }
    }

    // 4. Đối soát dataHash giai đoạn Phân phối (Distributor)
    if (stageNum >= 3) {
      const distributorPayloads: Record<string, any>[] = [];
      for (const receivedTime of this.getDateTimeCandidates(dbBatch.receivedTime)) {
        distributorPayloads.push({
          batchId: dbBatch.batchId,
          distributorName: dbBatch.distributorName,
          distributorContact: dbBatch.distributorContact,
          distributorType: dbBatch.distributorType,
          receivedTime,
          actualQuantity: dbBatch.actualQuantity,
          actualWeight: dbBatch.actualWeight,
          receiptNotes: dbBatch.receiptNotes || '',
          distributorWallet: (dbBatch.distributorWallet || '').toLowerCase(),
        });
      }
      const distributorErr = this.verifyStageIntegrity(
        '4. Phân phối',
        proof.distribution,
        dbBatch.distributorDataHash,
        dbBatch.distributorWallet,
        distributorPayloads,
      );
      if (distributorErr) {
        return { verified: false, currentStage: stageNum, error: distributorErr };
      }
    }

    // 5. Kiểm tra đúng giai đoạn tiếp nhận nếu truyền targetRole (từ Portal)
    const normalizedRole = targetRole?.trim().toUpperCase();
    if (normalizedRole === 'INSPECTOR' && stageNum > 0) {
      return {
        verified: false,
        currentStage: stageNum,
        error: `Lô hàng '${cleanId}' đã được kiểm định trước đó (Giai đoạn hiện tại: ${stageText}). Không thể thực hiện kiểm định lại để tránh trùng lặp dữ liệu.`,
      };
    }
    if (normalizedRole === 'LOGISTICS') {
      if (stageNum < 1) {
        return {
          verified: false,
          currentStage: stageNum,
          error: `Lô hàng '${cleanId}' mới ở giai đoạn [${stageText}] và chưa được Đơn vị Kiểm định đánh giá chất lượng. Vui lòng hoàn thành khâu Kiểm định trước khi tiếp nhận vận chuyển.`,
        };
      }
      if (stageNum > 1) {
        return {
          verified: false,
          currentStage: stageNum,
          error: `Lô hàng '${cleanId}' đã/đang được vận chuyển (Giai đoạn hiện tại: ${stageText}). Không thể tạo hành trình vận chuyển mới.`,
        };
      }
    }
    if (normalizedRole === 'DISTRIBUTOR') {
      if (stageNum < 2) {
        return {
          verified: false,
          currentStage: stageNum,
          error: `Lô hàng '${cleanId}' hiện ở giai đoạn [${stageText}] và chưa qua khâu Vận chuyển. Vui lòng hoàn thành khâu Vận chuyển trước khi tiếp nhận phân phối.`,
        };
      }
      if (stageNum > 2) {
        return {
          verified: false,
          currentStage: stageNum,
          error: `Lô hàng '${cleanId}' đã được tiếp nhận phân phối hoàn tất trước đó. Toàn bộ chuỗi cung ứng của lô hàng đã kết thúc.`,
        };
      }
    }

    const toMs = (ts: any): number | null => {
      const n = Number(ts || 0);
      return n > 0 ? n * 1000 : null;
    };

    return {
      verified: true,
      batch: {
        ...dbBatch,
        productImageCid: finalProductCid || null,
        certImageCid: finalCertCid || null,
      },
      stageNum,
      stageText,
      onChainTimes: {
        production: toMs(proof?.production?.timestamp),
        inspection: toMs(proof?.inspection?.timestamp),
        logistics: toMs(proof?.logistics?.timestamp),
        distribution: toMs(proof?.distribution?.timestamp),
      },
    };
  }

  async getStats() {
    const total = await this.prisma.batch.count();
    const created = await this.prisma.batch.count({ where: { stage: 'CREATED' } });
    const inspected = await this.prisma.batch.count({ where: { stage: 'INSPECTED' } });
    const inTransit = await this.prisma.batch.count({ where: { stage: 'IN_TRANSIT' } });
    const delivered = await this.prisma.batch.count({ where: { stage: 'DELIVERED' } });

    const recentBatches = await this.prisma.batch.findMany({
      take: 5,
      orderBy: { updatedAt: 'desc' },
      select: {
        batchId: true,
        productName: true,
        stage: true,
        createdAt: true,
        updatedAt: true,
        producerTxHash: true,
        distributorTxHash: true,
      },
    });

    return {
      total,
      byStage: {
        created,
        inspected,
        inTransit,
        delivered,
      },
      recentBatches,
    };
  }
}
