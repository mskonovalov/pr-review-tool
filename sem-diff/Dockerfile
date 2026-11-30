FROM --platform=linux/arm64 rust:1.100-slim-bookworm

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-34/wasi-sdk-34.0-arm64-linux.tar.gz \
    | tar -xz -C /opt \
    && mv /opt/wasi-sdk-34.0-arm64-linux /opt/wasi-sdk

RUN rustup target add wasm32-wasip2

ENV WASI_SDK_PATH=/opt/wasi-sdk \
    CC_wasm32_wasip2=/opt/wasi-sdk/bin/clang \
    AR_wasm32_wasip2=/opt/wasi-sdk/bin/llvm-ar \
    CFLAGS_wasm32_wasip2=--sysroot=/opt/wasi-sdk/share/wasi-sysroot \
    CARGO_TARGET_DIR=/target

WORKDIR /work
CMD ["sh", "-c", "cargo build --release --locked --target wasm32-wasip2 && mkdir -p out && cp /target/wasm32-wasip2/release/sem_diff.wasm out/"]
