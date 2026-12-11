# HỆ THỐNG TRUY XUẤT NGUỒN GỐC NÔNG SẢN TRÊN NỀN TẢNG BLOCKCHAIN (AGRITRACE)

**Hệ Thống Quản Lý, Xác Thực & Truy Xuất Nguồn Gốc Chuỗi Cung Ứng Nông Sản Dựa Trên Smart Contract Polygon Amoy, Kiến Trúc Lưu Trữ Lai (Hybrid On-chain / Off-chain) & Kiểm Tra Toàn Vẹn IPFS CID**

---

## 📌 1. Giới thiệu Tổng quan & Giá trị Cốt lõi

**AgriTrace** là giải pháp số hóa quy trình quản lý và truy xuất nguồn gốc nông sản theo chuỗi cung ứng tuyến tính khép kín 4 giai đoạn: **Sản xuất $\rightarrow$ Kiểm định $\rightarrow$ Vận chuyển $\rightarrow$ Phân phối**. Hệ thống kết hợp **Smart Contract (Polygon Amoy Testnet)**, **PostgreSQL (Prisma ORM)** và **định danh nội dung IPFS CIDv0** nhằm giải quyết triệt để bài toán minh bạch, hiệu năng và chi phí:

1. **Tính Bất biến & Chống Gian lận (Data & Media Integrity)**:
   - Toàn bộ dữ liệu nghiệp vụ của từng khâu được chuẩn hóa thành chuỗi JSON chuẩn tắc (`canonicalizeJson` sắp xếp key theo thứ tự bảng chữ cái) và băm bằng **SHA-256** (`bytes32`).
   - Ảnh nông sản và ảnh giấy chứng nhận kiểm định được tính mã định danh **IPFS CIDv0 (`Qm...`)** theo chuẩn UnixFS DAG-PB (và tự động đồng bộ lên Pinata IPFS nếu cấu hình). Mã CID này được nhúng trực tiếp vào payload trước khi băm SHA-256 lên Blockchain.
2. **Quy trình Blockchain-First 2 Pha (Atomic Consistency)**:
   - Mọi thao tác ghi đều trải qua 2 bước: Backend kiểm tra quyền + tính `dataHash` (`POST /api/batches/prepare/...`) $\rightarrow$ Người dùng ký giao dịch trên MetaMask (`recordProduction`, `recordInspection`, `recordLogistics`, `recordDistribution`) $\rightarrow$ Chỉ khi Blockchain xác nhận thành công, Backend mới lưu dữ liệu kèm `txHash` vào PostgreSQL (`POST /api/batches/...`). Không bao giờ sinh dữ liệu rác trong CSDL nếu giao dịch thất bại hoặc bị hủy.
3. **Đối soát Toàn vẹn 1:1 Tập trung & Chống Giả mạo Ảnh (`verifyBatch`)**:
   - Khi người dùng hoặc đối tác chuỗi cung ứng quét Mã QR, Backend truy vấn song song PostgreSQL và Smart Contract (với cơ chế **Multi-RPC Fallback**), **đọc lại bytes thực tế của file ảnh** để tính lại IPFS CIDv0 (không tin tưởng giá trị lưu sẵn), tái lập `dataHash` và đối chiếu khớp 1:1 với bằng chứng on-chain (`dataHash`, `signer`, `currentStage`).
4. **Phân quyền Phi tập trung (Decentralized RBAC)**:
   - Smart Contract sử dụng chuẩn `AccessControl` của OpenZeppelin với 4 vai trò chuỗi cung ứng (`PRODUCER_ROLE`, `INSPECTOR_ROLE`, `LOGISTICS_ROLE`, `DISTRIBUTOR_ROLE`) và `DEFAULT_ADMIN_ROLE`.

---

## 🌐 2. Thông tin Triển khai Thực tế (Production Deployment)

Hệ thống được đóng gói Docker, triển khai trên **AWS EC2** thông qua **Nginx Reverse Proxy** với chứng chỉ bảo mật **SSL Let's Encrypt**:

| Thành phần | Công nghệ / Nền tảng | Địa chỉ / Tham số |
| :--- | :--- | :--- |
| **Tên miền Chính thức (HTTPS)** | Nginx + Let's Encrypt SSL | [https://voting.io.vn/](https://voting.io.vn/) |
| **Trang chủ & Tra cứu Nhanh** | Next.js 14 App Router (Standalone) | [https://voting.io.vn/](https://voting.io.vn/) |
| **Cổng Nhập liệu Chuỗi Cung ứng** | Supply Chain Portal (4 vai trò) | [https://voting.io.vn/portal](https://voting.io.vn/portal) |
| **Trang Đăng ký Ví / Đổi Vai trò Test** | Wallet Onboarding | [https://voting.io.vn/register](https://voting.io.vn/register) |
| **Trang Tra cứu Nguồn gốc Công khai** | Public Traceability & QR Verification | [https://voting.io.vn/trace](https://voting.io.vn/trace) |
| **Trang Quản trị Phê duyệt Ví** | Admin Dashboard | [https://voting.io.vn/admin](https://voting.io.vn/admin) |
| **Quản trị Toàn diện CSDL & Cấu hình** | Superadmin Dashboard | [https://voting.io.vn/superadmin](https://voting.io.vn/superadmin) |
| **Backend API & Swagger Docs** | NestJS 10 + Prisma ORM | `https://voting.io.vn/api` / `https://voting.io.vn/api/docs` |
| **Healthcheck Endpoint** | Keep-alive Ping | [https://voting.io.vn/ping](https://voting.io.vn/ping) |
| **Smart Contract** | Solidity `^0.8.24` (`SupplyChainProof`) | `0x68Af0988167fddD7Eb5CE70485EA41f3A4a582a6` |
| **Mạng Blockchain** | Polygon Amoy Testnet | Chain ID: `80002` (`0x13882`), Token: `POL` |
| **Block Explorer** | PolygonScan Amoy | [Xem Contract trên PolygonScan](https://amoy.polygonscan.com/address/0x68Af0988167fddD7Eb5CE70485EA41f3A4a582a6) |
| **Hệ thống RPC Fallback** | Multi-RPC Redundancy | `publicnode.com`, `drpc.org`, `rpc-amoy.polygon.technology` |

---

## 🏗️ 3. Kiến trúc Hệ thống & Quy trình CI/CD

### 3.1. Sơ đồ Kiến trúc Docker & Lưu trữ Lai

```
           [Người dùng / Trình duyệt / Camera Quét Mã QR]
                                 │
                                 ▼ (HTTPS :443 / HTTP :80)
┌─────────────────────────────────────────────────────────────────────────┐
│                            agritrace-nginx                              │
│                (Nginx Alpine Reverse Proxy + Let's Encrypt)             │
└───────────────────┬──────────────────────────────────┬──────────────────┘
                    │ /                                │ /api, /uploads, /ping
                    ▼                                  ▼
┌───────────────────────────────────┐  ┌──────────────────────────────────┐
│        agritrace-frontend         │  │        agritrace-backend         │
│   (Next.js 14 + Ethers.js v6)     │  │     (NestJS 10 + Prisma ORM)     │
└─────────────────┬─────────────────┘  └────────┬────────────────┬────────┘
                  │                             │                │
                  │ Ký giao dịch (MetaMask)     │ SQL            │ Đọc/Ghi File
                  ▼                             ▼                ▼
┌───────────────────────────────────┐  ┌────────────────┐  ┌──────────────┐
│      Polygon Amoy Testnet         │  │ agritrace-db   │  │ ./uploads &  │
│  Smart Contract SupplyChainProof  │  │ (PostgreSQL16) │  │ Pinata IPFS  │
│  (dataHash, signer, stage, time)  │  └────────────────┘  └──────────────┘
└───────────────────────────────────┘
```

### 3.2. Quy trình CI/CD Tự động (GitHub Actions $\rightarrow$ GHCR $\rightarrow$ AWS EC2)

1. Khi push code lên nhánh `main` (hoặc chạy thủ công `workflow_dispatch`), workflow [deploy.yml](.github/workflows/deploy.yml) được kích hoạt.
2. **Job `build-and-push`**: Build Docker image `agritrace-backend` và `agritrace-frontend` (`linux/amd64`, tối ưu cache GHA) và đẩy lên **GitHub Container Registry (`ghcr.io`)** với tag `latest` và `${{ github.sha }}`.
3. **Job `deploy-aws`**: Kết nối SSH tới **AWS EC2**, cập nhật mã nguồn, pull image mới từ GHCR và khởi chạy bằng [docker-compose.aws.yml](docker-compose.aws.yml) + [nginx.aws.conf](nginx/nginx.aws.conf) (hỗ trợ tùy chọn `--profile tunnel` bật Cloudflare Quick Tunnel).
4. **Kiểm tra sức khỏe**: Tự động ping `http://localhost/ping` tối đa 25 lần (mỗi 3 giây) để xác nhận hệ thống vận hành ổn định, sau đó dọn image cũ (`docker image prune -f`).
5. **Khởi tạo máy chủ EC2 mới**: Hỗ trợ script [setup-aws-ec2.sh](scripts/setup-aws-ec2.sh) tự động tạo **2GB Swap** (tránh OOM trên Free Tier 1GB RAM) và cài đặt Docker Engine + Compose Plugin.

---

## 👥 4. Mô hình Phân quyền (RBAC) & Quản trị

### 4.1. Bốn Vai trò Chuỗi Cung ứng (Supply Chain Roles)

CSDL (`UserAccount`) hỗ trợ gán một hoặc nhiều vai trò chuỗi cung ứng (`role` chính và mảng `roles[]`), chỉ lưu 4 vai trò nghiệp vụ:

1. **Đơn vị Sản xuất (`PRODUCER`)**: Khởi tạo lô hàng (`BATCH-YYYY-XXXX`), ghi nhận giống, vật tư, địa điểm, ngày canh tác/thu hoạch, upload ảnh nông sản (tính IPFS CID) và sinh Mã QR.
2. **Đơn vị Kiểm định (`INSPECTOR`)**: Quét Mã QR lô hàng hợp lệ ở giai đoạn `CREATED`, nhập kết quả, chỉ tiêu, số/loại chứng nhận, cơ quan cấp, ngày cấp/hết hạn và upload ảnh scan chứng nhận (tính IPFS CID).
3. **Đơn vị Vận chuyển (`LOGISTICS`)**: Quét Mã QR lô hàng ở giai đoạn `INSPECTED`, chọn loại chủ thể (`Tổ chức` — bắt buộc mã vận chuyển, hoặc `Cá nhân` — không áp dụng mã vận chuyển), ghi nhận lộ trình, thời gian khởi hành/hoàn tất, nhiệt độ (`°C`), độ ẩm (`%`).
4. **Đơn vị Phân phối (`DISTRIBUTOR`)**: Quét Mã QR lô hàng ở giai đoạn `IN_TRANSIT`, ghi nhận đơn vị tiếp nhận, loại chủ thể (`Tổ chức` / `Cá nhân`), thời gian, số lượng và trọng lượng thực nhận để hoàn tất vòng đời (`DELIVERED`).

### 4.2. Hai Cấp độ Quản trị & Ví Admin Gán Cứng

Hệ thống quy định sẵn **2 địa chỉ ví Quản trị viên (`ADMIN`)** trong [admin.constants.ts](backend/src/admin.constants.ts) và [constants.ts](frontend/src/lib/constants.ts):
* `0xd308d759F0986aADe715d8B2bf18d58c1680b9CC`
* `0x33F34938981588Df03c8eB291C6abe75612eA49a`

**Đặc quyền & Cơ chế hoạt động:**
- Khi khởi động (`AccountsService.onModuleInit`), Backend tự động loại bỏ các bản ghi có vai trò `ADMIN` khỏi bảng `UserAccount` và đảm bảo 2 ví Admin luôn ở trạng thái `APPROVED` (không lưu SĐT, Email, Địa chỉ).
- **Trang Quản trị (`/admin`)**: Chỉ hiển thị trên Navbar và cho phép truy cập với 2 ví Admin. Hỗ trợ duyệt hồ sơ (`PENDING` $\rightarrow$ `APPROVED` kèm gọi hàm `grantRole` trên Smart Contract), từ chối (`REJECTED`) và xem thống kê tài khoản/lô hàng.
- **Chế độ Đổi Vai trò Thử nghiệm (`/register`)**: Khi ví Admin truy cập `/register`, giao diện tự động chuyển sang *"Thiết Lập Vai Trò Thử Nghiệm"*, kiểm tra `hasRole` trên Smart Contract (chỉ yêu cầu ký `grantRole` nếu chưa có quyền) và đồng bộ qua `PATCH /api/accounts/:id/roles`.
- **Trang Superadmin (`/superadmin`)**: Xác thực qua Header `x-wallet-address` (ví Admin) hoặc `x-superadmin-key` (giá trị `SUPERADMIN_KEY` trong bảng `SystemConfig`, mặc định `agritrace_root_2026`). Cung cấp CRUD toàn diện cho `UserAccount`, `Batch`, `SystemConfig` và công cụ dọn sạch dữ liệu kiểm thử (`POST /api/superadmin/clean-database`).

---

## 🔄 5. Luồng Xử lý Kỹ thuật Chi tiết

### 5.1. Quy trình Upload Ảnh & Định danh IPFS CIDv0

1. Khi người dùng chọn ảnh sản phẩm hoặc giấy chứng nhận trên `/portal`, Frontend gửi multipart form tới `POST /api/upload` (tối đa `10MB`, hỗ trợ `JPG`, `PNG`, `WebP`, `PDF`).
2. Backend lưu file tại `./uploads/` và tính **IPFS CIDv0 (`Qm...`)** bằng thuật toán nội bộ (`computeIpfsCidV0` trong [ipfs.util.ts](backend/src/upload/ipfs.util.ts)): đóng gói Protobuf UnixFS (`File`) + DAG-PB $\rightarrow$ SHA-256 $\rightarrow$ Multihash (`0x12 0x20`) $\rightarrow$ Base58btc.
3. Nếu biến môi trường `PINATA_JWT` (hoặc cặp `PINATA_API_KEY` + `PINATA_SECRET_API_KEY`) được cấu hình, Backend đồng bộ file lên Pinata IPFS và trả về `gatewayUrl` + `cid`.

### 5.2. Quy trình Ghi Dữ liệu Blockchain-First 2 Pha

Áp dụng đồng nhất cho cả 4 bước (`recordProduction`, `recordInspection`, `recordLogistics`, `recordDistribution`):
1. **Pha 1 — Prepare (`POST /api/batches/prepare/<role>`)**:
   - Kiểm tra ví đã `APPROVED` với đúng vai trò chưa và trạng thái lô hàng trong DB có hợp lệ không.
   - Với ảnh đính kèm, gọi `UploadService.getCidFromImageUrl` lấy CID thực tế.
   - Tạo object payload chuẩn, sắp xếp key đệ quy theo alphabet (`canonicalizeJson`) và băm SHA-256 (`ethers.sha256(ethers.toUtf8Bytes(...))`) để trả về `dataHash` (`bytes32`). **Chưa ghi DB.**
2. **Pha 2 — Ký On-chain (`sendContractTx` trong [web3.ts](frontend/src/lib/web3.ts))**:
   - Đảm bảo MetaMask đang ở mạng Polygon Amoy (`0x13882`), tự động gọi `wallet_addEthereumChain` nếu chưa có.
   - Ước lượng `gasLimit` qua RPC đọc ổn định kèm dự phòng **+25%**.
   - Áp dụng cấu hình phí tối thiểu cho Polygon Amoy (`maxPriorityFeePerGas` $\ge$ `35 Gwei`, `maxFeePerGas` $\ge$ `100 Gwei`) để tránh lỗi validator từ chối giao dịch.
   - Gọi `eth_blockNumber` làm ấm kết nối MetaMask, gửi giao dịch và chờ xác nhận block qua RPC ổn định (`waitForTransaction`). Nếu gặp lỗi `-32603`, giao diện cung cấp nút **"Tự động đổi RPC Polygon Amoy (1-Click)"**.
3. **Pha 3 — Lưu Off-chain (`POST /api/batches/<role>`)**:
   - Sau khi giao dịch thành công trên chuỗi, Frontend gửi lại toàn bộ payload kèm `txHash` để Backend lưu vào bảng `Batch` và cập nhật `stage`.

### 5.3. Quy trình Đối soát Bất biến 1:1 (`GET /api/batches/:batchId/verify`)

Khi người tiêu dùng mở `/trace/[batchId]`, bấm xem chi tiết ở Trang chủ, hoặc đối tác quét Mã QR trên `/portal` (truyền thêm `?targetRole=...`):
1. **Truy vấn song song**: Backend đọc bản ghi `Batch` từ PostgreSQL và gọi `exists` + `getBatchProof` từ Smart Contract `SupplyChainProof` (thử lần lượt qua danh sách RPC dự phòng, timeout 6 giây/node).
2. **Kiểm tra khớp giai đoạn**: So sánh `dbBatch.stage` với `currentStage` (`0..3`) trên Smart Contract.
3. **Kiểm tra toàn vẹn nội dung file ảnh**: Gọi `UploadService.getCidFromImageUrl` đọc lại bytes thực tế của `productImageUrl` (và `certImageUrl` nếu `stage >= 1`) để tính lại IPFS CIDv0. Nếu ảnh bị xóa hoặc bị thay thế bằng ảnh khác, quá trình xác thực dừng lại và báo lỗi ngay lập tức.
4. **Tái lập & So khớp `dataHash` + `signer` từng giai đoạn**:
   - Tái tạo payload cho mọi giai đoạn đã hoàn tất (hỗ trợ biến thể định dạng ngày/giờ UTC, Local và GMT+7 qua `getDateCandidates` và `getDateTimeCandidates`).
   - Xác minh đồng thời 4 điều kiện cho mỗi khâu (`isStageIntegrityValid`):
     - `onChainHash` khác `ZeroHash`
     - `dbDataHash === onChainHash`
     - `dbWallet === onChainSigner`
     - `computeSha256(candidatePayload) === onChainHash`
5. **Kiểm tra trình tự quy trình (khi có `targetRole`)**:
   - `INSPECTOR` chỉ được tiếp nhận khi `stageNum === 0` (`CREATED`).
   - `LOGISTICS` chỉ được tiếp nhận khi `stageNum === 1` (`INSPECTED`).
   - `DISTRIBUTOR` chỉ được tiếp nhận khi `stageNum === 2` (`IN_TRANSIT`).
   - Nếu sai thứ tự, trả về thông báo chi tiết kèm `currentStage` để Frontend hiển thị thanh tiến trình trực quan.
6. **Tối ưu chuyển trang (`sessionStorage` Handoff)**: Khi xác thực thành công từ Trang chủ hoặc `/trace`, kết quả được lưu tạm trong `sessionStorage` (TTL 15 giây) để trang `/trace/[batchId]` hiển thị ngay không phải gọi lại RPC.

---

## 💻 6. API Endpoints Chính

| Nhóm | Method & Path | Mô tả |
| :--- | :--- | :--- |
| **Hệ thống** | `GET /ping`, `GET /api/ping` | Kiểm tra trạng thái sống & uptime của server |
| **Cấu hình** | `GET /api/config` | Lấy cấu hình công khai (`CONTRACT_ADDRESS`, `RPC_URL`, `CHAIN_ID`, `EXPLORER_URL`...) |
| **Upload & IPFS** | `POST /api/upload` | Tải file (ảnh/PDF $\le 10$MB), tính IPFS CIDv0 & pin Pinata (nếu cấu hình) |
| | `GET /api/upload/cid?url=...` | Tính lại IPFS CIDv0 từ file nội bộ hoặc URL từ xa |
| **Tài khoản** | `POST /api/accounts/register` | Đăng ký hồ sơ ví tham gia chuỗi cung ứng |
| | `GET /api/accounts/me/:walletAddress` | Lấy thông tin tài khoản, danh sách `roles` và cờ `isAdmin` |
| | `GET /api/accounts`, `GET /api/accounts/stats` | Danh sách tài khoản (lọc theo `status`, `role`) & thống kê |
| | `PATCH /api/accounts/:id/status` | Cập nhật trạng thái duyệt (`APPROVED`/`REJECTED`) và `txHashGrantRole` |
| | `PATCH /api/accounts/:id/roles` | Cập nhật danh sách vai trò chuỗi cung ứng |
| **Lô hàng** | `POST /api/batches/prepare/:stage` | Kiểm tra quyền & tính `dataHash` trước khi ký (`producer`/`inspector`/`logistics`/`distributor`) |
| | `POST /api/batches/:stage` | Lưu dữ liệu lô hàng & `txHash` sau khi giao dịch on-chain thành công |
| | `GET /api/batches`, `GET /api/batches/stats` | Danh sách lô hàng & thống kê theo giai đoạn |
| | `GET /api/batches/:batchId/verify` | Đối soát toàn vẹn 1:1 giữa PostgreSQL, file ảnh (IPFS CID) và Smart Contract |
| **Superadmin** | `POST /api/superadmin/auth` | Xác thực bằng ví Admin hoặc `SUPERADMIN_KEY` |
| | `GET/POST/PUT/DELETE /api/superadmin/users\|batches\|configs` | Quản trị CRUD toàn bộ dữ liệu hệ thống |
| | `POST /api/superadmin/clean-database` | Xóa sạch bảng `Batch` và `UserAccount` phục vụ kiểm thử |

---

## 🛠️ 7. Hướng dẫn Cài đặt & Chạy Thử Nghiệm

### 7.1. Chạy Toàn bộ bằng Docker Compose (Local / VPS)

```bash
# 1. Clone mã nguồn
git clone https://github.com/dinhtnguyenn/PTIT_Master_TruyXuatNguocGocNongSan.git
cd PTIT_Master_TruyXuatNguocGocNongSan

# 2. Build và khởi chạy toàn bộ container (PostgreSQL, Backend, Frontend, Nginx)
docker compose up --build -d

# 3. Kiểm tra trạng thái các container
docker compose ps
```

- **Nginx Gateway:** `http://localhost` (hoặc HTTPS nếu đã cấu hình chứng chỉ)
- **Frontend Direct:** `http://localhost:3000`
- **Backend API & Swagger:** `http://localhost:4000/api` và `http://localhost:4000/api/docs`

*(Trên môi trường AWS EC2 dùng image build sẵn từ GHCR, sử dụng `docker compose -f docker-compose.aws.yml up -d`.)*

### 7.2. Chạy Thủ công Từng Thành phần (Development Mode)

Yêu cầu: **Node.js $\ge$ 20.x** (tương thích Docker image `node:20-alpine`), **PostgreSQL 16**, tiện ích **MetaMask**.

#### Bước 1: Cơ sở dữ liệu & Backend
```bash
cd backend
npm install

# Cấu hình biến môi trường DATABASE_URL, PORT, RPC_URL, CONTRACT_ADDRESS (và PINATA_JWT nếu có)
# Đồng bộ schema PostgreSQL
npx prisma generate
npx prisma db push

# (Tùy chọn) Nạp dữ liệu mẫu BATCH-2024-HOALOC-001
npx ts-node prisma/seed.ts

# Khởi chạy Backend (port 4000)
npm run start:dev
```

#### Bước 2: Frontend
```bash
cd ../frontend
npm install

# Khởi chạy Next.js dev server (port 3000)
npm run dev
```

#### Bước 3: Smart Contract (Biên dịch, Test & Deploy)
```bash
cd ../contracts
npm install

# Biên dịch Smart Contract
npx hardhat compile

# Chạy unit test (Hardhat local network)
npx hardhat test

# Deploy lên mạng Polygon Amoy Testnet (cần AMOY_RPC_URL và PRIVATE_KEY trong .env)
npx hardhat run scripts/deploy.js --network polygonAmoy
```
*(Script `deploy.js` tự động cấp `DEFAULT_ADMIN_ROLE` cho ví Admin chính và xuất ABI + địa chỉ contract ra `shared/contract-deployment.json` cùng `frontend/src/lib/contract-deployment.json`.)*

---

## 📂 8. Cấu trúc Thư mục Dự án

```
PTIT_Master_TruyXuatNguocGocNongSan/
├── .github/workflows/
│   └── deploy.yml                  # CI/CD: Build & Push GHCR -> Deploy AWS EC2 qua SSH
├── backend/                        # NestJS 10 REST API + Prisma ORM
│   ├── prisma/
│   │   ├── schema.prisma           # Định nghĩa 3 bảng: UserAccount, Batch, SystemConfig
│   │   └── seed.ts                 # Dữ liệu mẫu (4 tài khoản & lô BATCH-2024-HOALOC-001)
│   ├── src/
│   │   ├── accounts/               # Đăng ký, duyệt ví, quản lý đa vai trò & Admin cứng
│   │   ├── batches/                # Prepare (tính SHA-256), Record, Verify 1:1 on-chain
│   │   ├── config/                 # Cấu hình động SystemConfig & seed mặc định
│   │   ├── superadmin/             # API quản trị toàn diện CRUD & clean-database
│   │   ├── upload/                 # Multer upload, tính IPFS CIDv0 & đồng bộ Pinata
│   │   ├── admin.constants.ts      # Danh sách 2 ví Admin gán cứng
│   │   ├── hash.util.ts            # canonicalizeJson & computeSha256
│   │   └── main.ts                 # Bootstrap NestJS, ValidationPipe & Swagger (/api/docs)
│   └── Dockerfile
├── frontend/                       # Next.js 14 App Router + Tailwind CSS + Ethers.js v6
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx            # Trang chủ: tìm kiếm, quét QR & danh sách lô hàng
│   │   │   ├── portal/page.tsx     # Cổng nhập liệu 4 vai trò (Blockchain-First + QR Modal)
│   │   │   ├── trace/page.tsx      # Trang tra cứu công khai
│   │   │   ├── trace/[batchId]/    # Chi tiết 4 bảng nguồn gốc, CID, Lightbox ảnh & QR tải về
│   │   │   ├── register/page.tsx   # Đăng ký ví & Đổi vai trò thử nghiệm cho Admin
│   │   │   ├── admin/page.tsx      # Duyệt hồ sơ & cấp quyền on-chain (grantRole)
│   │   │   └── superadmin/page.tsx # Bảng điều khiển Superadmin
│   │   ├── components/             # Navbar, QrScannerModal, CopyableAddress, DateInput, ToastProvider
│   │   └── lib/                    # web3.ts (gas override, 1-click RPC), constants.ts, ABI
│   └── Dockerfile
├── contracts/                      # Hardhat + OpenZeppelin Contracts
│   ├── contracts/SupplyChainProof.sol
│   ├── scripts/                    # deploy.js, grantAdmin.js
│   ├── test/SupplyChainProof.test.js
│   └── hardhat.config.js
├── nginx/
│   ├── nginx.conf                  # Reverse Proxy + SSL cho môi trường chuẩn
│   └── nginx.aws.conf              # Reverse Proxy + SSL cho triển khai AWS EC2
├── scripts/
│   └── setup-aws-ec2.sh            # Script cài Docker + 2GB Swap cho Ubuntu EC2
├── shared/
│   └── contract-deployment.json    # Thông tin deploy & ABI dùng chung
├── docker-compose.yml              # Cấu hình build local từ source
├── docker-compose.aws.yml          # Cấu hình chạy ảnh GHCR trên AWS EC2 (+ profile tunnel)
├── DOCS_THUYET_TRINH.md            # Tài liệu chuyên sâu toàn bộ dự án phục vụ thuyết trình
└── README.md                       # Tài liệu tổng quan & hướng dẫn vận hành
