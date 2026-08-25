declare namespace Cloudflare {
  interface Env {
    BUCKET: R2Bucket;
    ASSETS: Fetcher;
  }
}

interface Env extends Cloudflare.Env {}
