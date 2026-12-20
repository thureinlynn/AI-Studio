import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getAllTrips, getAllPartners } from '../server/storage.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function generatePlatformPdfs() {
  const outputDir = path.resolve(__dirname, '../public/docs');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const trips = await getAllTrips();
  const partners = await getAllPartners();

  // 1. Generate API & Architecture Specification PDF
  const apiDocPath = path.resolve(outputDir, 'LuuKyone_API_Specification.pdf');
  const apiDocDoc = new PDFDocument({ margin: 50 });
  apiDocDoc.pipe(fs.createWriteStream(apiDocPath));

  apiDocDoc.fontSize(22).fillColor('#1e293b').text('LuuKyone Platform Specification', { align: 'left' });
  apiDocDoc.fontSize(12).fillColor('#64748b').text('Traveler Extra Space Classifieds & Cargo Services Directory', { align: 'left' });
  apiDocDoc.moveDown(1.5);

  apiDocDoc.fontSize(16).fillColor('#0284c7').text('1. System Architecture Overview');
  apiDocDoc.fontSize(10).fillColor('#334155').text(
    'LuuKyone is built as a robust full-stack Progressive Web App and Android-ready platform. ' +
    'It connects international travelers who have surplus baggage capacity with senders who need ' +
    'parcels, documents, and commercial cargo transported across borders. Communication takes place ' +
    'directly via WhatsApp, Viber, and Telegram channels.'
  );
  apiDocDoc.moveDown(1);

  apiDocDoc.fontSize(16).fillColor('#0284c7').text('2. Core REST API Endpoints');
  apiDocDoc.fontSize(10).fillColor('#334155').text(
    '• GET /api/trips - Retrieve all active and completed travel baggage listings.\n' +
    '• POST /api/trips - Create a new traveler baggage listing (Auth required).\n' +
    '• PATCH /api/trips/:id - Update or complete a trip post.\n' +
    '• GET /api/partners - Retrieve all verified cargo forwarding services.\n' +
    '• POST /api/cargo/login - Authenticate independent cargo service accounts.\n' +
    '• GET /api/admin/users - Admin console user management.'
  );
  apiDocDoc.moveDown(1);

  apiDocDoc.fontSize(16).fillColor('#0284c7').text('3. Platform Metrics');
  apiDocDoc.fontSize(10).fillColor('#334155').text(
    `Total Active Travel Listings: ${trips.length}\n` +
    `Verified Cargo Forwarding Partners: ${partners.length}\n` +
    'Database Engine: Firebase Firestore + Secure Local JSON Cache\n' +
    'Security: Rate-limited Express backend with Gzip compression and Firestore security rules.'
  );

  apiDocDoc.end();

  // 2. Generate Cargo Partner Directory PDF
  const partnerDocPath = path.resolve(outputDir, 'LuuKyone_Cargo_Directory.pdf');
  const partnerDoc = new PDFDocument({ margin: 50 });
  partnerDoc.pipe(fs.createWriteStream(partnerDocPath));

  partnerDoc.fontSize(22).fillColor('#1e293b').text('LuuKyone Cargo Partner Directory', { align: 'left' });
  partnerDoc.fontSize(12).fillColor('#64748b').text('Verified Commercial Forwarding Services & Warehouse Depots', { align: 'left' });
  partnerDoc.moveDown(1.5);

  partners.forEach((partner, index) => {
    partnerDoc.fontSize(14).fillColor('#0284c7').text(`${index + 1}. ${partner.name}`);
    partnerDoc.fontSize(10).fillColor('#334155').text(
      `Tagline: ${partner.tagline}\n` +
      `Website: ${partner.websiteUrl || 'N/A'}\n` +
      `Regions: ${partner.serviceRegions.map(r => r.country).join(', ')}\n` +
      `Branches: ${partner.addresses.length} location(s)\n` +
      `Subscription: ${partner.subscriptionTier === 'cargo_partner' ? 'Cargo Partner Active' : 'Free Plan'}`
    );
    partnerDoc.moveDown(0.8);
  });

  partnerDoc.end();

  console.log('PDF documents generated successfully in public/docs/');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  generatePlatformPdfs().catch(console.error);
}
