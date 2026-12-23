/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Synth Studio's own pages are named page.web.tsx. The iPad apps (MC_APP=1) hold only the piano
  // and guitar teachers, so their build does not know that ending: none of Synth Studio's code
  // goes into them. ios/build-web.sh and ios-guitar/build-web.sh check it.
  pageExtensions: [...(process.env.MC_APP === '1' ? [] : ['web.tsx']), 'tsx', 'ts', 'jsx', 'js'],
  // The iPad app carries the piano teacher inside it as plain files, so it
  // opens with no connection. `MC_APP=1 next build` writes those files to
  // `out-app`. See ios/README.md.
  ...(process.env.MC_APP === '1' ? { output: 'export', distDir: 'out-app', images: { unoptimized: true } } : {}),
};

export default nextConfig;
