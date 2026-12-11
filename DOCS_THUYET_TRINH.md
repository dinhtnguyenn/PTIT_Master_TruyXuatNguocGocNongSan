# TÀI LIỆU TOÀN DIỆN DỰ ÁN & HƯỚNG DẪN THUYẾT TRÌNH — AGRITRACE

> Tài liệu này tổng hợp đầy đủ **bối cảnh bài toán, kiến trúc kỹ thuật, cơ chế xử lý chi tiết trong mã nguồn, hạ tầng triển khai, kịch bản demo trực tiếp và bộ câu hỏi phản biện (Q&A)** giúp người trình bày nắm vững 100% dự án **AgriTrace** trước khi thuyết trình.

---

## MỤC LỤC

1. [Tóm tắt Dự án (Elevator Pitch)](#1-tóm-tắt-dự-án-elevator-pitch)
2. [Bài toán Thực tế & Lựa chọn Kiến trúc Lai (Hybrid On-chain / Off-chain)](#2-bài-toán-thực-tế--lựa-chọn-kiến-trúc-lai)
3. [Kiến trúc Tổng thể & Công nghệ Sử dụng](#3-kiến-trúc-tổng-thể--công-nghệ-sử-dụng)
4. [Giải thích Chuyên sâu Từng Cơ chế Xử lý Trong Code](#4-giải-thích-chuyên-sâu-từng-cơ-chế-xử-lý-trong-code)
   - 4.1. [Smart Contract `SupplyChainProof.sol` & Phân quyền OpenZeppelin](#41-smart-contract-supplychainproofsol--phân-quyền-openzeppelin)
   - 4.2. [Thuật toán Chuẩn hóa JSON & Băm SHA-256 (`hash.util.ts`)](#42-thuật-toán-chuẩn-hóa-json--băm-sha-256-hashutilts)
   - 4.3. [Định danh & Bảo vệ Toàn vẹn File Ảnh bằng IPFS CIDv0 (`ipfs.util.ts` & `upload.service.ts`)](#43-định-danh--bảo-vệ-toàn-vẹn-file-ảnh-bằng-ipfs-cidv0)
   - 4.4. [Quy trình Giao dịch Blockchain-First 2 Pha (`prepare` $\rightarrow$ `MetaMask` $\rightarrow$ `record`)](#44-quy-trình-giao-dịch-blockchain-first-2-pha)
   - 4.5. [Tối ưu Giao dịch Polygon Amoy trên MetaMask (`web3.ts`)](#45-tối-ưu-giao-dịch-polygon-amoy-trên-metamask-web3ts)
   - 4.6. [Cơ chế Đối soát Toàn vẹn 1:1 Tập trung tại Backend (`verifyBatch`)](#46-cơ-chế-đối-soát-toàn-vẹn-11-tập-trung-tại-backend)
   - 4.7. [Quản lý Tài khoản, Ví Admin Gán cứng & Superadmin](#47-quản-lý-tài-khoản-ví-admin-gán-cứng--superadmin)
5. [Cơ sở Dữ liệu PostgreSQL (Prisma Schema)](#5-cơ-sở-dữ-liệu-postgresql-prisma-schema)
6. [Hạ tầng Triển khai Thực tế & CI/CD (AWS EC2 + GHCR + Nginx SSL)](#6-hạ-tầng-triển-khai-thực-tế--cicd)
7. [Cấu trúc Giao diện & Tính năng Người dùng (Frontend App Router)](#7-cấu-trúc-giao-diện--tính-năng-người-dùng)
8. [Kịch bản Thuyết trình & Demo Trực tiếp (Từng Bước Cụ Thể)](#8-kịch-bản-thuyết-trình--demo-trực-tiếp)
9. [Bộ Câu hỏi Phản biện Thường gặp & Hướng Trả lời (Q&A)](#9-bộ-câu-hỏi-phản-biện-thường-gặp--hướng-trả-lời-qa)

---

## 1. Tóm tắt Dự án (Elevator Pitch)

- **Tên hệ thống:** **AgriTrace** — Hệ thống Quản lý & Truy xuất Nguồn gốc Chuỗi Cung ứng Nông sản trên nền tảng Blockchain.
- **Mục tiêu:** Minh bạch hóa toàn bộ vòng đời một lô nông sản qua **4 mắt xích bắt buộc theo thứ tự tuyến tính**:
  $$\text{1. Sản xuất (Producer)} \longrightarrow \text{2. Kiểm định (Inspector)} \longrightarrow \text{3. Vận chuyển (Logistics)} \longrightarrow \text{4. Phân phối (Distributor)}$$
- **Điểm khác biệt kỹ thuật cốt lõi:**
  1. **Lưu trữ lai (Hybrid On-chain / Off-chain):** Dữ liệu chi tiết nằm ở PostgreSQL để truy vấn nhanh; chỉ lưu **dấu vân tay SHA-256 (`dataHash`)**, **địa chỉ ví người ký (`signer`)**, **giai đoạn (`currentStage`)** và **thời gian khối (`block.timestamp`)** lên Smart Contract Polygon Amoy.
  2. **Toàn vẹn cả dữ liệu chữ lẫn file ảnh/chứng chỉ:** Ảnh sản phẩm và ảnh giấy chứng nhận được tính mã **IPFS CIDv0 (`Qm...`)** từ chính nội dung nhị phân của file và nhúng vào `dataHash` trước khi ký on-chain.
  3. **Kiểm tra chống giả mạo chủ động:** Khi tra cứu, Backend **tính lại CID từ bytes ảnh thực tế** và tính lại SHA-256 để đối chiếu 1:1 với Smart Contract. Chỉ cần sửa 1 ký tự trong CSDL hoặc tráo 1 pixel ảnh, hệ thống phát hiện và chặn hiển thị ngay.

---

## 2. Bài toán Thực tế & Lựa chọn Kiến trúc Lai

### 2.1. Vấn đề của hệ thống truy xuất truyền thống (CSDL tập trung)
- Dữ liệu nằm hoàn toàn trong một database truyền thống: quản trị viên hoặc bên nội bộ có thể âm thầm sửa ngày thu hoạch, thay đổi kết quả kiểm định, sửa nhiệt độ bảo quản xe lạnh hoặc tráo giấy chứng nhận sau khi hàng đã gặp sự cố mà người tiêu dùng không hề hay biết.
- Thiếu cơ chế phân định trách nhiệm rõ ràng giữa các bên (Ai đã xác nhận? Xác nhận vào lúc nào?).

### 2.2. Tại sao không lưu toàn bộ dữ liệu và ảnh trực tiếp lên Blockchain?
- **Chi phí gas cực lớn:** Lưu hàng chục trường text + file ảnh vài MB trực tiếp vào storage của EVM Smart Contract tốn chi phí khổng lồ và vượt giới hạn block gas.
- **Hiệu năng tìm kiếm kém:** Smart Contract không tối ưu cho truy vấn tìm kiếm theo tên sản phẩm, lọc theo trạng thái, thống kê dashboard.
- **Quyền riêng tư vận hành:** Một số thông tin vận hành/quản trị cần khả năng truy vấn, lọc nhanh ở tầng API mà vẫn giữ tính bất biến của bằng chứng gốc.

### 2.3. Giải pháp của AgriTrace: Kiến trúc Lai (Hybrid) + Chuỗi Tuyến tính
- **Off-chain (PostgreSQL + Local/Pinata IPFS):** Lưu đầy đủ biểu mẫu nghiệp vụ của 4 bảng và file ảnh/PDF.
- **On-chain (Polygon Amoy Smart Contract `SupplyChainProof`):** Lưu bằng chứng mật mã học (`bytes32 dataHash`, `address signer`, `uint256 timestamp`, `enum Stage`).
- **Kết quả:** Tối ưu chi phí gas, tốc độ phản hồi web mượt mà như Web2, nhưng **mức độ đảm bảo toàn vẹn tương đương Web3 thuần túy** (bất kỳ thay đổi nào trên DB hoặc file ảnh đều làm sai lệch `SHA-256`, không khớp với `dataHash` bất biến trên Polygon).

---

## 3. Kiến trúc Tổng thể & Công nghệ Sử dụng

| Tầng (Layer) | Công nghệ / Thư viện | Vai trò trong Hệ thống |
| :--- | :--- | :--- |
| **Blockchain & Contract** | Solidity `^0.8.24`, Hardhat `2.22`, OpenZeppelin `AccessControl` (`^5.0.2`), Polygon Amoy Testnet (Chain ID `80002`) | Thực thi phân quyền RBAC on-chain, ép thứ tự 4 giai đoạn chuỗi cung ứng, lưu bất biến `StepProof` và phát sự kiện (`BatchCreated`, `BatchInspected`, `BatchTransported`, `BatchDelivered`). |
| **Frontend (Web App)** | Next.js `14.2.15` (App Router, Standalone), React `18`, Tailwind CSS `3.4`, Ethers.js `6.12`, `html5-qrcode`, `qrcode`, `lucide-react` | Giao diện tra cứu công khai, quét QR bằng camera/ảnh, sinh mã QR tải về, kết nối MetaMask ký giao dịch, Portal nhập liệu 4 vai trò, trang Admin & Superadmin. |
| **Backend (REST API)** | NestJS `10`, Prisma ORM `5.14`, Ethers.js `6.12`, Multer, Swagger (`@nestjs/swagger`), `class-validator` | Nghiệp vụ xác thực quyền ví, tính `dataHash` chuẩn tắc, tính IPFS CIDv0 & pin Pinata, đối soát 1:1 on-chain, cung cấp API & Swagger (`/api/docs`). |
| **Database & File** | PostgreSQL `16-alpine`, thư mục `./uploads/` + Pinata IPFS (tùy chọn) | Lưu `UserAccount`, `Batch`, `SystemConfig` và file ảnh nông sản / giấy chứng nhận. |
| **Hạ tầng & CI/CD** | Docker, Docker Compose, Nginx Alpine, Let's Encrypt SSL, GitHub Actions, GHCR (`ghcr.io`), AWS EC2 Ubuntu | Reverse proxy HTTPS (`voting.io.vn`), tự động build image đa tầng trên GitHub Actions, đẩy lên GHCR và triển khai qua SSH lên AWS EC2. |

---

## 4. Giải thích Chuyên sâu Từng Cơ chế Xử lý Trong Code

Phần này đi thẳng vào các file xử lý thực tế để bạn tự tin giải thích chi tiết kỹ thuật nếu được hỏi sâu.

### 4.1. Smart Contract `SupplyChainProof.sol` & Phân quyền OpenZeppelin

File: [SupplyChainProof.sol](contracts/contracts/SupplyChainProof.sol) (đã deploy tại `0x68Af0988167fddD7Eb5CE70485EA41f3A4a582a6` trên Polygon Amoy).

1. **Định nghĩa 5 vai trò theo chuẩn `AccessControl`:**
   - `DEFAULT_ADMIN_ROLE` (`0x00...00`): Quản trị viên gốc, có quyền gọi `grantRole` / `revokeRole` cho các ví khác.
   - `PRODUCER_ROLE = keccak256("PRODUCER_ROLE")`
   - `INSPECTOR_ROLE = keccak256("INSPECTOR_ROLE")`
   - `LOGISTICS_ROLE = keccak256("LOGISTICS_ROLE")`
   - `DISTRIBUTOR_ROLE = keccak256("DISTRIBUTOR_ROLE")`
2. **Máy trạng thái tuyến tính (`enum Stage`):**
   - `0: Created` $\rightarrow$ `1: Inspected` $\rightarrow$ `2: InTransit` $\rightarrow$ `3: Delivered`.
   - Ràng buộc cứng bằng `require` trong Smart Contract:
     - `recordProduction`: yêu cầu `onlyRole(PRODUCER_ROLE)` và `!_batchExists[batchId]`.
     - `recordInspection`: yêu cầu `onlyRole(INSPECTOR_ROLE)` và `b.currentStage == Stage.Created`.
     - `recordLogistics`: yêu cầu `onlyRole(LOGISTICS_ROLE)` và `b.currentStage == Stage.Inspected`.
     - `recordDistribution`: yêu cầu `onlyRole(DISTRIBUTOR_ROLE)` và `b.currentStage == Stage.InTransit`.
   - **Ý nghĩa khi thuyết trình:** Ngay cả khi ai đó cố tình gọi trực tiếp Smart Contract bỏ qua Frontend/Backend, EVM vẫn từ chối giao dịch nếu sai vai trò hoặc nhảy cóc giai đoạn.
3. **Cấu trúc lưu trữ gọn nhẹ:**
   - Mỗi bước lưu `struct StepProof { bytes32 dataHash; address signer; uint256 timestamp; }`.
   - Hàm view `getBatchProof(batchId)` trả về toàn bộ `BatchInfo` (gồm `currentStage` và 4 `StepProof`) chỉ trong **1 lần gọi RPC duy nhất**.

### 4.2. Thuật toán Chuẩn hóa JSON & Băm SHA-256 (`hash.util.ts`)

File: [hash.util.ts](backend/src/hash.util.ts)

- **Vấn đề:** Trong JavaScript/JSON, `{ a: 1, b: 2 }` và `{ b: 2, a: 1 }` có ý nghĩa giống nhau nhưng `JSON.stringify` sẽ ra 2 chuỗi khác nhau $\rightarrow$ mã băm SHA-256 sẽ khác nhau hoàn toàn.
- **Giải pháp:** Hàm `canonicalizeJson(obj)` duyệt đệ quy mọi object và **sắp xếp các key theo thứ tự bảng chữ cái (`Object.keys(obj).sort()`)** trước khi ghép chuỗi JSON chuẩn.
- Sau đó `computeSha256(data)` băm UTF-8 bytes của chuỗi chuẩn tắc bằng `ethers.sha256(...)` để ra chuỗi hex `bytes32` (`0x...`) lưu lên Smart Contract.

### 4.3. Định danh & Bảo vệ Toàn vẹn File Ảnh bằng IPFS CIDv0

Files: [ipfs.util.ts](backend/src/upload/ipfs.util.ts), [upload.controller.ts](backend/src/upload/upload.controller.ts), [upload.service.ts](backend/src/upload/upload.service.ts)

- **Tại sao cần IPFS CID?** Nếu chỉ lưu `productImageUrl` (ví dụ `/uploads/123.jpg`) trong `dataHash`, kẻ tấn công có thể giữ nguyên tên file `/uploads/123.jpg` trên ổ đĩa nhưng thay nội dung bằng ảnh giả mà `dataHash` text vẫn không đổi.
- **Cách AgriTrace giải quyết triệt để:**
  1. Khi upload file (`POST /api/upload`, giới hạn `10MB`, chỉ nhận `JPG/PNG/WebP/PDF`), hàm `computeIpfsCidV0(buffer)` **tự tính mã IPFS CIDv0 (`Qm...`) hoàn toàn nội bộ** theo chuẩn UnixFS DAG-PB (`0x08 0x02` File node $\rightarrow$ `0x0a` DAG-PB node $\rightarrow$ SHA-256 $\rightarrow$ Multihash `0x12 0x20` $\rightarrow$ Base58btc) mà **không phụ thuộc dịch vụ bên thứ 3** (vẫn hoạt động 100% khi offline/local).
  2. Nếu máy chủ có cấu hình `PINATA_JWT` (hoặc `PINATA_API_KEY` + `PINATA_SECRET_API_KEY`), Backend tự động pin file lên **Pinata IPFS** và trả về gateway URL.
  3. Trường `productImageCid` (Producer) và `certImageCid` (Inspector) được đưa trực tiếp vào payload tính `dataHash` trước khi ký lên Polygon.
  4. **Khi xác thực (`verifyBatch`)**: Backend gọi `UploadService.getCidFromImageUrl()` để **đọc lại bytes thực tế của file** (ưu tiên đọc từ `./uploads/` cục bộ, hoặc tải HTTP/HTTPS nếu là URL từ xa với timeout 8 giây) và **tính lại CIDv0 mới**, hoàn toàn không tin trường CID lưu sẵn.

### 4.4. Quy trình Giao dịch Blockchain-First 2 Pha

Files: [batches.controller.ts](backend/src/batches/batches.controller.ts), [batches.service.ts](backend/src/batches/batches.service.ts), [portal/page.tsx](frontend/src/app/portal/page.tsx)

Thay vì lưu vào Database trước rồi mới ký ví (dễ tạo dữ liệu mồ côi nếu user từ chối MetaMask hoặc hết gas), AgriTrace áp dụng mô hình **Prepare $\rightarrow$ Sign On-chain $\rightarrow$ Persist Off-chain**:

1. **Bước 1 — Prepare (`POST /api/batches/prepare/{producer|inspector|logistics|distributor}`):**
   - Kiểm tra tài khoản ví đã `APPROVED` và có đúng role chưa (`checkPermission`).
   - Kiểm tra điều kiện lô hàng (chưa tồn tại với Producer; đúng `stage` hiện tại với Inspector/Logistics/Distributor; bắt buộc `shippingCode` nếu Logistics là `Tổ chức`).
   - Tính `dataHash` và trả về Frontend (**không ghi vào PostgreSQL**).
2. **Bước 2 — Ký & Chờ Xác nhận On-chain (`sendContractTx`):**
   - Frontend gọi `recordProduction` / `recordInspection` / `recordLogistics` / `recordDistribution` trên Smart Contract thông qua MetaMask.
   - Chờ giao dịch được xác nhận ít nhất 1 block và nhận `receipt.hash` (`txHash`).
   - Nếu user bấm "Reject" trên MetaMask hoặc giao dịch revert, quá trình dừng lại và **CSDL vẫn sạch hoàn toàn**.
3. **Bước 3 — Ghi DB (`POST /api/batches/{producer|inspector|logistics|distributor}`):**
   - Frontend gửi toàn bộ dữ liệu + `txHash` về Backend. Backend tính lại `dataHash` và lưu chính thức vào bảng `Batch` cùng `stage` mới.

### 4.5. Tối ưu Giao dịch Polygon Amoy trên MetaMask (`web3.ts`)

File: [web3.ts](frontend/src/lib/web3.ts)

Mạng Polygon Amoy Testnet thường gặp lỗi `JSON-RPC -32603` hoặc kẹt giao dịch nếu phí priority fee thấp hơn ngưỡng validator (25–30 Gwei) hoặc MetaMask bị ngắt kết nối nhàn rỗi. `sendContractTx` xử lý 4 lớp bảo vệ:
1. **Tự động chuyển/thêm mạng (`ensurePolygonAmoyNetwork`)**: Kiểm tra Chain ID `0x13882` (`80002`), tự động cấu hình mạng Polygon Amoy với đơn vị `POL`.
2. **Gas Fee Override (`getGasOverrides`)**: Đọc `getFeeData()` từ RPC ổn định và đặt mức sàn tối thiểu **`maxPriorityFeePerGas >= 35 Gwei`** và **`maxFeePerGas >= 100 Gwei`**, đồng thời ước lượng `gasLimit` cộng thêm **+25% buffer**.
3. **Làm ấm kết nối MetaMask**: Gọi `eth_blockNumber` trước khi gửi giao dịch để giảm lỗi `-32603` ở lần bấm đầu tiên.
4. **Chờ xác nhận qua Read RPC ổn định & Nút sửa lỗi 1-Click**: Dùng `readProvider.waitForTransaction(tx.hash, 1, 90000)` tránh timeout của extension MetaMask; nếu gặp `-32603`, UI hiển thị nút **"Tự động đổi RPC Polygon Amoy (1-Click)"** (`updateMetaMaskRpc`).

### 4.6. Cơ chế Đối soát Toàn vẹn 1:1 Tập trung tại Backend (`verifyBatch`)

Files: [batches.service.ts](backend/src/batches/batches.service.ts), [constants.ts](frontend/src/lib/constants.ts)

Toàn bộ luồng xác thực được thực hiện tập trung tại endpoint `GET /api/batches/:batchId/verify?targetRole=...`:

1. **Làm sạch mã QR (`cleanScannedBatchId`)**: Tự động tách `batchId` dù người dùng quét cả URL `https://voting.io.vn/trace/BATCH-2026-1234` hay chuỗi text thuần.
2. **Multi-RPC Fallback (`readOnChainBatchProof`)**: Thử kết nối lần lượt qua RPC cấu hình trong `SystemConfig`/env và các node dự phòng (`publicnode.com`, `drpc.org`, `rpc-amoy.polygon.technology`), timeout 6 giây mỗi node.
3. **Kiểm tra đồng bộ `stage`**: Đối chiếu `dbBatch.stage` với `proof.currentStage` (`0..3`) từ Smart Contract.
4. **Xác minh từng giai đoạn (`isStageIntegrityValid`)**:
   - Tính lại IPFS CIDv0 từ ảnh thực tế (`productImageUrl`, `certImageUrl`).
   - Tái tạo payload cho từng giai đoạn đã đi qua (`>= 0`, `>= 1`, `>= 2`, `>= 3`).
   - Xử lý lệch múi giờ ngày/giờ giữa Browser và Server (`getDateCandidates`, `getDateTimeCandidates` hỗ trợ UTC, Local và GMT+7) để đối chiếu chính xác tuyệt đối với `onChainHash`.
   - Khẳng định đồng thời: `onChainHash != 0x0`, `dbDataHash == onChainHash`, `dbWallet == onChainSigner`, và `computeSha256(payload) == onChainHash`.
5. **Kiểm tra điều kiện tiếp nhận cho Portal (`targetRole`)**:
   - `INSPECTOR` chỉ hợp lệ khi `stageNum === 0`.
   - `LOGISTICS` chỉ hợp lệ khi `stageNum === 1`.
   - `DISTRIBUTOR` chỉ hợp lệ khi `stageNum === 2`.
   - Nếu sai giai đoạn, trả về lỗi rõ ràng + `currentStage` để giao diện vẽ **Thanh tiến trình 4 bước** (Xám: đã xong, Xanh: bước tiếp theo cần làm, Trắng: chưa tới).
6. **Tối ưu chuyển trang (`sessionStorage` Handoff)**: Khi user bấm xem một lô hàng từ Trang chủ hoặc `/trace`, kết quả verify đã kiểm tra thành công được lưu tạm vào `sessionStorage` (hiệu lực 15 giây) để trang `/trace/[batchId]` mở ra tức thì không cần verify lặp lại.

### 4.7. Quản lý Tài khoản, Ví Admin Gán cứng & Superadmin

Files: [accounts.service.ts](backend/src/accounts/accounts.service.ts), [admin.constants.ts](backend/src/admin.constants.ts), [superadmin.service.ts](backend/src/superadmin/superadmin.service.ts)

- **Hai ví Admin gán cứng:**
  - `0xd308d759F0986aADe715d8B2bf18d58c1680b9CC`
  - `0x33F34938981588Df03c8eB291C6abe75612eA49a`
- **Cơ chế tự động khi khởi động Backend (`AccountsService.onModuleInit`)**:
  - Xóa các bản ghi mang vai trò `ADMIN` khỏi bảng `UserAccount` (bảng này chỉ quản lý 4 vai trò chuỗi cung ứng).
  - Đảm bảo 2 ví Admin luôn có bản ghi `APPROVED` với thông tin cá nhân (`phoneNumber`, `email`, `address`) để trống.
  - Chuẩn hóa tách riêng SĐT, Email, Địa chỉ từ trường `contactInfo` cũ.
- **Chế độ Kiểm thử nhanh cho Admin trên `/register`:**
  - Khi kết nối ví Admin vào `/register`, màn hình tự chuyển sang *"Thiết Lập Vai Trò Thử Nghiệm"* cho phép chọn nhanh 1 trong 4 vai trò (`PRODUCER`, `INSPECTOR`, `LOGISTICS`, `DISTRIBUTOR`).
  - Frontend gọi `readContract.hasRole(...)` để kiểm tra trước; **chỉ yêu cầu ký `grantRole` lên Polygon khi ví chưa có vai trò đó trên Smart Contract**, sau đó đồng bộ DB qua `PATCH /api/accounts/:id/roles`.
- **Quản trị Superadmin (`/superadmin`):**
  - Đăng nhập bằng **Ví Admin** hoặc **Secret Key** (`SUPERADMIN_KEY` lưu trong `SystemConfig`, mặc định `agritrace_root_2026`).
  - Hỗ trợ CRUD toàn bộ 3 bảng (`UserAccount`, `Batch`, `SystemConfig`) và nút **Clean Database** (`POST /api/superadmin/clean-database`) để dọn sạch lô hàng/tài khoản phục vụ demo lại từ đầu.

---

## 5. Cơ sở Dữ liệu PostgreSQL (Prisma Schema)

File: [schema.prisma](backend/prisma/schema.prisma) gồm 3 bảng chính:

1. **`UserAccount`**:
   - `walletAddress` (unique, lowercase), `role` (vai trò chính), `roles` (`String[]` hỗ trợ đa vai trò), `organizationName`, `phoneNumber`, `email`, `address`, `contactInfo`, `status` (`PENDING` / `APPROVED` / `REJECTED`), `txHashGrantRole`.
2. **`Batch`**:
   - Định danh: `batchId` (unique, vd `BATCH-2026-XXXX`), `stage` (`CREATED` / `INSPECTED` / `IN_TRANSIT` / `DELIVERED`), `createdByAddress` (FK $\rightarrow$ `UserAccount.walletAddress`).
   - **Nhóm Producer (13 trường):** `productName`, `category`, `quantity`, `weight`, `seedOrigin`, `farmingSupplies`, `productionLocation`, `cultivationStartDate`, `harvestDate`, `productImageUrl`, `producerDataHash`, `producerTxHash`, `producerWallet`.
   - **Nhóm Inspector (11 trường):** `inspectionResult`, `inspectionCriteria`, `certificateCode`, `certificateType`, `issuingAuthority`, `issuedDate`, `expiryDate`, `certImageUrl`, `inspectorDataHash`, `inspectorTxHash`, `inspectorWallet`.
   - **Nhóm Logistics (14 trường):** `transporterName`, `transporterContact`, `transporterType` (`Tổ chức`/`Cá nhân`), `shippingCode`, `originLocation`, `destLocation`, `departureTime`, `completionTime`, `temperature`, `humidity`, `storageNotes`, `logisticsDataHash`, `logisticsTxHash`, `logisticsWallet`.
   - **Nhóm Distributor (10 trường):** `distributorName`, `distributorContact`, `distributorType` (`Tổ chức`/`Cá nhân`), `receivedTime`, `actualQuantity`, `actualWeight`, `receiptNotes`, `distributorDataHash`, `distributorTxHash`, `distributorWallet`.
3. **`SystemConfig`**:
   - Lưu cặp `key` / `value` / `description` cấu hình động (tự seed qua `ConfigService.onModuleInit`): `CONTRACT_ADDRESS`, `RPC_URL`, `CHAIN_ID`, `CHAIN_NAME`, `ADMIN_WALLETS`, `SUPERADMIN_KEY`, `SYSTEM_NAME`, `EXPLORER_URL`.

---

## 6. Hạ tầng Triển khai Thực tế & CI/CD

### 6.1. Luồng Request Production
```
Client (HTTPS :443) ──▶ Nginx (agritrace-nginx, Let's Encrypt SSL voting.io.vn)
                          ├── /api/*     ──▶ NestJS Backend (:4000) ──▶ PostgreSQL 16 (:5432)
                          ├── /uploads/* ──▶ NestJS Static Uploads (/app/uploads)
                          ├── /ping      ──▶ NestJS Healthcheck
                          └── /*         ──▶ Next.js Standalone Frontend (:3000)
```

### 6.2. Hai chế độ Docker Compose
- **Local / Self-build (`docker-compose.yml`):** Tự build image Backend và Frontend từ mã nguồn tại chỗ, cấu hình Nginx qua [nginx.conf](nginx/nginx.conf).
- **Production AWS EC2 (`docker-compose.aws.yml`):**
  - Chạy trực tiếp image build sẵn từ **GHCR** (`ghcr.io/<owner>/agritrace-backend` và `agritrace-frontend`).
  - PostgreSQL có `healthcheck` (`pg_isready`), Backend chờ DB sẵn sàng mới chạy `npx prisma db push --accept-data-loss` rồi khởi động `dist/main.js`.
  - Giới hạn log Docker (`max-size: 10m`, `max-file: 3`) chống đầy ổ đĩa EC2.
  - Hỗ trợ profile `tunnel` (`cloudflared`) nếu muốn cấp HTTPS tunnel tạm thời không cần domain.
  - Script [setup-aws-ec2.sh](scripts/setup-aws-ec2.sh) tự cấu hình **2GB Swap** cho EC2 Free Tier (1GB RAM) và cài Docker.

### 6.3. CI/CD Tự động (`.github/workflows/deploy.yml`)
- Push vào `main` $\rightarrow$ Build & push `linux/amd64` images lên `ghcr.io` với GHA cache $\rightarrow$ SSH vào AWS EC2 $\rightarrow$ `git reset --hard origin/main` $\rightarrow$ `docker compose -f docker-compose.aws.yml pull && up -d` $\rightarrow$ Vòng lặp healthcheck `/ping` $\rightarrow$ Dọn image cũ.

---

## 7. Cấu trúc Giao diện & Tính năng Người dùng

| Đường dẫn (Route) | Đối tượng sử dụng | Chức năng chính |
| :--- | :--- | :--- |
| `/` (`page.tsx`) | Mọi người dùng | Trang chủ: Thanh tìm kiếm theo mã lô / tên / loại sản phẩm, nút **Quét mã QR** (Camera hoặc Upload ảnh), danh sách các lô hàng hiện có. |
| `/trace` (`trace/page.tsx`) | Người tiêu dùng | Trang tra cứu công khai, lọc danh sách và quét QR để đi tới xác thực từng lô. |
| `/trace/[batchId]` (`trace/[batchId]/page.tsx`) | Người tiêu dùng / Đối tác | Trang chi tiết nguồn gốc đã xác thực 1:1 với Blockchain: hiển thị mã QR sản phẩm (tải về `QR-<batchId>.png`), 4 bảng thông tin chi tiết kèm **timestamp on-chain**, link **Giao dịch Blockchain** tới PolygonScan, **IPFS CID**, và **Image Lightbox** (phóng to/thu nhỏ `50%–300%`, phím `Esc`/`+`/`-`, tải ảnh). |
| `/register` (`register/page.tsx`) | Đối tác mới & Admin | Đối tác nhập SĐT, Email và chọn 1 trong 4 vai trò gửi duyệt; Ví Admin hiển thị chế độ *Thiết lập Vai trò Thử nghiệm* đồng bộ thẳng lên Smart Contract. |
| `/portal` (`portal/page.tsx`) | 4 vai trò đã `APPROVED` | Cổng nhập liệu Blockchain-First. **Producer** điền form tạo lô và nhận modal QR (`ma-qr-<batchId>.png`). **Inspector / Logistics / Distributor** phải quét QR hợp lệ đúng giai đoạn mới mở form nhập liệu. Hỗ trợ **Role Switcher** cho ví có nhiều vai trò. |
| `/admin` (`admin/page.tsx`) | 2 ví Admin gán cứng | Tab *Tài Khoản* (lọc `Chờ duyệt` / `Đã duyệt` / `Từ chối`, bấm Duyệt sẽ gọi `grantRole` trên Polygon Amoy trước khi lưu DB) & Tab *Thống Kê*. |
| `/superadmin` (`superadmin/page.tsx`) | Admin / Người giữ Key | Quản trị toàn diện User, Batch, SystemConfig (CRUD) và công cụ *Clean Database* phục vụ kiểm thử. |

---

## 8. Kịch bản Thuyết trình & Demo Trực tiếp

### 8.1. Checklist Chuẩn bị Trước Khi Thuyết Trình
- [ ] Mở sẵn trình duyệt có **MetaMask** đã cài đặt, chọn mạng **Polygon Amoy Testnet**, đảm bảo các ví demo đều có sẵn một ít **POL** test để trả phí gas.
- [ ] Chuẩn bị sẵn 1–2 ảnh mẫu sạch trên máy (1 ảnh nông sản, 1 ảnh giấy chứng nhận VietGAP) để demo tính năng upload + tính IPFS CID.
- [ ] Mở sẵn 2 tab phụ để đối chiếu khi cần:
  - Tab 1: `https://voting.io.vn/` (Production) hoặc `http://localhost` (Local).
  - Tab 2: PolygonScan Amoy Contract (`https://amoy.polygonscan.com/address/0x68Af0988167fddD7Eb5CE70485EA41f3A4a582a6`).
  - Tab 3 (nếu muốn demo phát hiện gian lận): `https://voting.io.vn/superadmin`.

### 8.2. Kịch bản Thuyết trình Khuyến nghị (~10–12 phút)

1. **Phần 1 — Đặt vấn đề & Kiến trúc (~2 phút):**
   - Nêu bất cập truy xuất nguồn gốc hiện nay (dữ liệu tập trung dễ bị sửa ngầm, ảnh chứng chỉ dễ bị tráo).
   - Trình bày giải pháp **Kiến trúc Lai (Hybrid)**: PostgreSQL lưu chi tiết + IPFS CID bảo vệ file ảnh + Polygon Amoy lưu `SHA-256 dataHash` và `signer` theo 4 bước tuyến tính.
2. **Phần 2 — Demo Onboarding & Phân quyền RBAC (~2 phút):**
   - Kết nối ví mới ở `/register`, gửi đăng ký vai trò $\rightarrow$ Chuyển sang ví Admin vào `/admin` bấm **Duyệt** $\rightarrow$ Chỉ cho hội đồng xem popup MetaMask thực thi `grantRole` on-chain thực sự.
   - *(Mẹo tiết kiệm thời gian khi demo 4 vai trò)*: Giới thiệu nhanh tính năng **Thiết lập Vai trò Thử nghiệm** của ví Admin trên `/register` để chuyển linh hoạt giữa 4 vai trò nếu chỉ dùng 1 ví test trong lúc thuyết trình, hoặc chuyển qua 4 ví riêng biệt trên MetaMask.
3. **Phần 3 — Demo Vòng đời 4 Giai đoạn (~4 phút):**
   - **Bước 1 (Producer tại `/portal`):** Điền thông tin lô (vd: *Xoài Cát Hòa Lộc*), upload ảnh sản phẩm $\rightarrow$ chỉ rõ hệ thống tự tính ra **Mã định danh IPFS (CID) `Qm...`** $\rightarrow$ bấm *Lưu & Ký Blockchain* $\rightarrow$ ký MetaMask (`recordProduction`) $\rightarrow$ xuất hiện modal **Mã QR**, tải ảnh Mã QR về máy.
   - **Bước 2 (Chứng minh chặn sai thứ tự):** Đổi sang vai trò **Logistics**, quét thử mã QR vừa tạo $\rightarrow$ Hệ thống **chặn ngay lập tức** và hiển thị thanh tiến trình 4 bước chỉ rõ lô hàng chưa qua **Kiểm định**.
   - **Bước 3 (Inspector tại `/portal`):** Quét ảnh QR vừa tải $\rightarrow$ hệ thống verify hợp lệ ở giai đoạn `1. Đã sản xuất` $\rightarrow$ mở form Kiểm định $\rightarrow$ nhập mã chứng nhận, upload ảnh chứng nhận (sinh CID) $\rightarrow$ ký `recordInspection`.
   - **Bước 4 (Logistics & Distributor):** Lần lượt quét QR hoàn tất vận chuyển (hiển thị lựa chọn `Tổ chức`/`Cá nhân`, nhiệt độ, độ ẩm) và phân phối (`actualQuantity`, `actualWeight`) $\rightarrow$ lô hàng đạt trạng thái **`4. Đã phân phối`**.
4. **Phần 4 — Demo Tra cứu Người tiêu dùng & Thử thách Chống Gian lận (~3 phút):**
   - Dùng điện thoại (hoặc tab trình duyệt ẩn danh **không có ví MetaMask**) mở `/trace/<batchId>` hoặc quét QR từ trang chủ.
   - Chỉ ra: 4 bảng thông tin đầy đủ, thời gian xác thực on-chain, link mở trực tiếp giao dịch trên **PolygonScan**, IPFS CID và **Image Lightbox** phóng to giấy chứng nhận.
   - **Điểm nhấn ăn điểm (Demo phát hiện gian lận):** Vào `/superadmin` (hoặc sửa trực tiếp DB), cố tình sửa một thông tin nhỏ của lô hàng (ví dụ sửa `weight` từ `100` thành `200`, hoặc đổi `inspectionResult`) $\rightarrow$ quay lại trang `/trace/<batchId>` tải lại trang $\rightarrow$ Hệ thống lập tức báo lỗi **"Xác thực lô hàng thất bại! Phát hiện sai lệch giữa thông tin hiển thị và bằng chứng xác thực trên Blockchain"**. Sau đó sửa trả lại giá trị cũ $\rightarrow$ trang tra cứu hoạt động bình thường trở lại!

---

## 9. Bộ Câu hỏi Phản biện Thường gặp & Hướng Trả lời (Q&A)

### Câu 1: Nếu người quản trị cơ sở dữ liệu (hoặc hacker) sửa dữ liệu trong PostgreSQL, hoặc thay thế file ảnh trên server thì hệ thống có phát hiện được không?
**Trả lời:** Có, phát hiện **100%** ngay tại thời điểm truy vấn:
- Ở pha ghi dữ liệu, mọi trường nghiệp vụ (kể cả `productImageCid` và `certImageCid`) được sắp xếp key chuẩn tắc (`canonicalizeJson`) rồi băm `SHA-256` lưu bất biến vào `SupplyChainProof` trên Polygon.
- Ở pha tra cứu (`GET /api/batches/:batchId/verify`), Backend **không tin tưởng dữ liệu DB**, mà đọc lại toàn bộ trường DB, **đọc lại bytes thực tế của file ảnh** để tính lại IPFS CIDv0, rồi băm `SHA-256` lại từ đầu và so sánh với `dataHash` + `signer` + `currentStage` trên Smart Contract. Mọi thay đổi dù chỉ 1 ký tự hay 1 byte ảnh đều làm thay đổi mã băm và kích hoạt cảnh báo giả mạo ngay lập tức.

### Câu 2: Tại sao Smart Contract không lưu toàn bộ ảnh và biểu mẫu để phi tập trung hoàn toàn?
**Trả lời:** Vì 3 lý do thực tiễn về chi phí và hiệu năng:
1. Lưu chuỗi văn bản dài và file nhị phân lên EVM storage tốn phí gas rất cao, không khả thi cho nông sản giá trị thấp đến trung bình.
2. Smart Contract chỉ cần đóng vai trò **tầng neo niềm tin (Trust Anchor)**: lưu `bytes32 dataHash` (32 bytes cố định), `address signer`, `uint256 timestamp`, `Stage`.
3. Nhờ kết hợp **IPFS CIDv0** nhúng trong `dataHash`, dù ảnh lưu ở server hay Pinata IPFS thì tính toàn vẹn của file ảnh vẫn được neo chặt vào Blockchain với chi phí gas không đổi.

### Câu 3: Nếu người dùng bấm "Từ chối" trên MetaMask hoặc giao dịch bị lỗi giữa chừng thì PostgreSQL có bị lưu dữ liệu rác không?
**Trả lời:** Không. Hệ thống thiết kế theo quy trình **Blockchain-First 2 Pha**:
- Endpoint `/batches/prepare/<role>` chỉ kiểm tra hợp lệ và trả về `dataHash`, hoàn toàn không ghi vào DB.
- Chỉ sau khi `sendContractTx` nhận được `receipt` xác nhận giao dịch đã thành công trên Polygon Amoy, Frontend mới gọi `/batches/<role>` kèm `txHash` để lưu vào PostgreSQL. Nếu người dùng hủy ký hoặc tx revert, CSDL hoàn toàn không bị ảnh hưởng.

### Câu 4: Tại sao không dùng một dịch vụ ngoài để sinh IPFS CID mà tự cài đặt hàm `computeIpfsCidV0` trong Backend?
**Trả lời:**
- Theo đặc tả IPFS UnixFS DAG-PB, CIDv0 chỉ là hàm tất định (deterministic) trên nội dung bytes của file (Protobuf UnixFS $\rightarrow$ DAG-PB $\rightarrow$ SHA-256 $\rightarrow$ Multihash $\rightarrow$ Base58).
- Việc tự tính CIDv0 nội bộ giúp hệ thống: (1) hoạt động độc lập cả khi không có Pinata/Internet hoặc không bị giới hạn rate-limit API bên thứ 3; (2) khi có cấu hình `PINATA_JWT`, CID tự tính khớp chuẩn với CID mà Pinata IPFS trả về; (3) cho phép Backend tự tính lại CID từ file bytes khi xác thực `verifyBatch`.

### Câu 5: Mạng Polygon Amoy Testnet thỉnh thoảng bị lỗi RPC (`-32603`) hoặc trễ block giữa các node, dự án đã xử lý vấn đề này như thế nào?
**Trả lời:** Hệ thống xử lý ở cả Frontend và Backend:
- **Khi ghi (Frontend `web3.ts`):** Đặt mức phí priority fee tối thiểu `35 Gwei` (`maxFeePerGas >= 100 Gwei`), ước lượng `gasLimit` +25% buffer, gọi `eth_blockNumber` làm ấm kết nối MetaMask trước khi gửi tx, theo dõi receipt qua Read RPC ổn định thay vì phụ thuộc hoàn toàn vào provider của ví, và có nút *Tự động đổi RPC Polygon Amoy (1-Click)*.
- **Khi đọc/đối soát (Backend `batches.service.ts`):** Sử dụng cơ chế **Multi-RPC Fallback** (thử tuần tự qua RPC cấu hình, `publicnode.com`, `drpc.org`, `rpc-amoy.polygon.technology`, timeout 6 giây/node) để tránh trường hợp một RPC node bị down hoặc trễ block làm gián đoạn việc tra cứu.

### Câu 6: Tại sao trong `verifyBatch` lại có `getDateCandidates` và `getDateTimeCandidates`?
**Trả lời:** Vì thời điểm ký ở Frontend, input HTML `<input type="date">` / `<input type="datetime-local">` gửi chuỗi ngày/giờ theo giờ địa phương của trình duyệt (ví dụ `YYYY-MM-DD` hoặc `YYYY-MM-DDTHH:mm`), trong khi PostgreSQL lưu kiểu `DateTime` theo chuẩn UTC (`ISO 8601`). Khi Backend tái lập payload để tính lại `SHA-256`, việc sinh tập ứng viên ngày/giờ (Local, UTC, GMT+7, ISO) giúp tránh lỗi sai khác định dạng chuỗi thời gian giữa trình duyệt người nhập và múi giờ của container Docker chạy trên server AWS.

### Câu 7: Tại sao chọn Polygon (EVM) thay vì Hyperledger Fabric hay Ethereum Mainnet?
**Trả lời:**
- So với **Ethereum Mainnet**: Polygon tương thích hoàn toàn EVM/Solidity/MetaMask nhưng tốc độ xác nhận khối nhanh (~2 giây) và phí gas thấp hơn rất nhiều, phù hợp bài toán chuỗi cung ứng có tần suất ghi nhận cao.
- So với **Hyperledger Fabric** (Permissioned): Polygon là mạng công khai (Public Blockchain), người tiêu dùng bất kỳ chỉ cần quét QR có thể kiểm chứng độc lập giao dịch trên PolygonScan mà không cần tin vào hạ tầng node riêng của doanh nghiệp, trong khi vẫn kiểm soát được ai được phép ghi dữ liệu nhờ OpenZeppelin `AccessControl`.

### Câu 8: Hướng phát triển mở rộng của hệ thống trong tương lai là gì?
**Trả lời:**
1. **Tích hợp IoT (Cảm biến nhiệt độ/độ ẩm tự động):** Thay vì tài xế tự nhập nhiệt độ/độ ẩm ở bước Logistics, kết nối thiết bị IoT trên xe lạnh đẩy log định kỳ và đóng gói Merkle Root/Hash chuỗi log lên Smart Contract.
2. **Account Abstraction (ERC-4337) / Gasless Meta-transaction:** Hỗ trợ nông dân hoặc hợp tác xã ký giao dịch qua ví nhúng / relayer trả hộ phí gas (`POL`) để người dùng phổ thông không cần tự mua token trả phí.
3. **Triển khai Polygon PoS Mainnet & Pinata Cluster / Filecoin:** Đưa Smart Contract lên Mainnet và sao lưu phân tán đa node IPFS cho các chứng chỉ an toàn thực phẩm dài hạn.
4. **Hỗ trợ tách/gộp lô (Batch Splitting / Merging):** Cho phép một lô hàng lớn tại kho phân phối tách thành nhiều lô nhỏ tới nhiều hệ thống siêu thị khác nhau.
