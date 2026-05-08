#!/usr/bin/env node

/**
 * Search Data Seeder
 * 
 * Populates MongoDB collections with data from:
 * - Backend templates directory
 * - Backend uploads directory  
 * - Generated portfolios directory
 * 
 * Usage:
 *   node scripts/seed-search-data.js /path/to/python/backend
 */

const { MongoClient } = require('mongodb');
const fs = require('fs').promises;
const path = require('path');

const MONGO_URL = process.env.MONGO_URL || 'mongodb+srv://user:pass@host/db';
const DB_NAME = process.env.DB_NAME || 'studlyf_db';

// Get backend path from CLI arg or env
const BACKEND_PATH = process.argv[2] || process.env.BACKEND_PATH || '../backend';

async function seedTemplates(db, backendPath) {
  console.log('Seeding templates...');
  const templatesCol = db.collection('templates');
  const templateDir = path.join(backendPath, 'templates');
  
  try {
    const files = await fs.readdir(templateDir);
    
    for (const filename of files) {
      if (!filename.endsWith('.html')) continue;
      
      const templateName = filename.replace('.html', '');
      const existing = await templatesCol.findOne({ filename });
      
      if (existing) {
        console.log(`  ✓ Template ${filename} already exists`);
        continue;
      }
      
      const filePath = path.join(templateDir, filename);
      const content = await fs.readFile(filePath, 'utf-8');
      
      // Extract metadata from filename and HTML content
      const description = content.match(/<title>(.*?)<\/title>/)?.[1] || templateName;
      const category = filename.includes('resume') ? 'resume' : 'portfolio';
      
      await templatesCol.insertOne({
        name: templateName,
        filename: filename,
        category: category,
        description: description || `${templateName} portfolio template`,
        content_preview: content.substring(0, 500),
        created_at: new Date(),
        file_size: content.length,
        type: 'html'
      });
      
      console.log(`  ✓ Seeded template: ${filename}`);
    }
  } catch (error) {
    console.log(`  ! Templates directory not found or error: ${error.message}`);
  }
}

async function seedUploads(db, backendPath) {
  console.log('Seeding uploads...');
  const uploadsCol = db.collection('uploads');
  const uploadsDir = path.join(backendPath, 'uploads');
  
  try {
    const files = await fs.readdir(uploadsDir);
    
    for (const filename of files) {
      if (filename === '.DS_Store') continue;
      
      const existing = await uploadsCol.findOne({ filename });
      if (existing) {
        console.log(`  ✓ Upload ${filename} already indexed`);
        continue;
      }
      
      const filePath = path.join(uploadsDir, filename);
      const stat = await fs.stat(filePath);
      
      // Determine mimetype
      let mimetype = 'application/octet-stream';
      if (filename.endsWith('.pdf')) mimetype = 'application/pdf';
      else if (filename.endsWith('.jpg') || filename.endsWith('.jpeg')) mimetype = 'image/jpeg';
      else if (filename.endsWith('.png')) mimetype = 'image/png';
      else if (filename.endsWith('.doc') || filename.endsWith('.docx')) mimetype = 'application/msword';
      
      await uploadsCol.insertOne({
        filename: filename,
        mimetype: mimetype,
        size: stat.size,
        uploaded_at: stat.birthtime,
        url: `/uploads/${filename}`,
        user_id: null, // Can be updated when user uploads
        status: 'stored'
      });
      
      console.log(`  ✓ Indexed upload: ${filename}`);
    }
  } catch (error) {
    console.log(`  ! Uploads directory not found or error: ${error.message}`);
  }
}

async function seedPortfolios(db, backendPath) {
  console.log('Seeding portfolios...');
  const portfoliosCol = db.collection('portfolios');
  const portfoliosDir = path.join(backendPath, 'generated_portfolios');
  
  try {
    const files = await fs.readdir(portfoliosDir);
    
    for (const filename of files) {
      if (!filename.endsWith('.html')) continue;
      
      const existing = await portfoliosCol.findOne({ filename });
      if (existing) {
        console.log(`  ✓ Portfolio ${filename} already indexed`);
        continue;
      }
      
      const filePath = path.join(portfoliosDir, filename);
      const content = await fs.readFile(filePath, 'utf-8');
      
      // Extract username from filename or content
      const username = filename.replace('.html', '');
      const title = content.match(/<title>(.*?)<\/title>/)?.[1] || `${username}'s Portfolio`;
      
      await portfoliosCol.insertOne({
        filename: filename,
        username: username,
        title: title,
        content: content.substring(0, 1000), // Store preview
        full_content: content,
        created_at: new Date(),
        url: `/portfolios/${filename}`,
        user_id: null, // Can be linked to user when available
        status: 'published'
      });
      
      console.log(`  ✓ Indexed portfolio: ${filename}`);
    }
  } catch (error) {
    console.log(`  ! Generated portfolios directory not found or error: ${error.message}`);
  }
}

async function seedAll() {
  const client = new MongoClient(MONGO_URL);
  
  try {
    console.log(`\n📚 Starting search data seeding...\n`);
    console.log(`Backend path: ${BACKEND_PATH}`);
    console.log(`MongoDB: ${DB_NAME}\n`);
    
    await client.connect();
    const db = client.db(DB_NAME);
    
    // Create indices
    console.log('Creating search indices...');
    const templates = db.collection('templates');
    const uploads = db.collection('uploads');
    const portfolios = db.collection('portfolios');
    
    await templates.createIndex({ name: "text", description: "text", category: "text" });
    await uploads.createIndex({ filename: "text", mimetype: "text", user_id: 1 });
    await portfolios.createIndex({ username: "text", title: "text", content: "text", user_id: 1 });
    console.log('✓ Search indices created\n');
    
    // Seed data
    await seedTemplates(db, BACKEND_PATH);
    await seedUploads(db, BACKEND_PATH);
    await seedPortfolios(db, BACKEND_PATH);
    
    console.log('\n✅ Search data seeding complete!\n');
    
  } catch (error) {
    console.error('❌ Seeding failed:', error.message);
    process.exit(1);
  } finally {
    await client.close();
  }
}

seedAll();
