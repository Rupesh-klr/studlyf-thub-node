#!/usr/bin/env node

/**
 * MIGRATION HELPER SCRIPT
 * 
 * This script helps understand how to seed data from the Python backend
 * to the new Node.js backend. It provides examples of the expected data structure.
 * 
 * The actual data migration would typically be done using MongoDB Compass or
 * a script that reads from the Python backend's MongoDB and writes to Node backend.
 */

const { MongoClient, ObjectId } = require('mongodb');

const MONGO_URL = process.env.MONGO_URL || 'mongodb+srv://user:pass@host/db';
const DB_NAME = process.env.DB_NAME || 'studlyf_db';

async function seedSampleData() {
  const client = new MongoClient(MONGO_URL);
  
  try {
    await client.connect();
    const db = client.db(DB_NAME);
    
    // === SAMPLE ADS ===
    const adsCollection = db.collection('ads');
    
    const sampleAds = [
      {
        order: 1,
        active: true,
        card_type: 'sponsor',
        title: 'Featured Sponsor',
        description: 'Supporting innovation and learning',
        media_url: 'https://example.com/sponsor1.jpg',
        media_type: 'image',
        eyebrow: 'Partner',
        tag: 'featured'
      },
      {
        order: 2,
        active: true,
        card_type: 'partner',
        title: 'Our Partners',
        description: 'Industry leaders supporting students',
        media_url: 'https://example.com/partner.jpg',
        media_type: 'image'
      }
    ];
    
    console.log('Ads sample structure:', sampleAds[0]);
    
    // === SAMPLE COURSES ===
    const coursesCollection = db.collection('courses');
    
    const sampleCourses = [
      {
        title: 'Web Development Fundamentals',
        description: 'Learn HTML, CSS, and JavaScript from scratch',
        role_tag: 'Frontend',
        difficulty: 'Beginner',
        image: 'https://example.com/course1.jpg',
        skills: ['HTML', 'CSS', 'JavaScript'],
        duration: '6 weeks',
        instructor: 'John Doe',
        instructor_name: 'John Doe',
        instructor_image: 'https://example.com/instructor1.jpg',
        price: 0.0,
        rating: 4.8,
        total_reviews: 350,
        total_hours: 24,
        category: 'Web Development',
        level: 'Beginner',
        is_bestseller: true,
        is_premium: false,
        last_updated: new Date('2024-05-01').toISOString()
      },
      {
        title: 'React Advanced Patterns',
        description: 'Master advanced React concepts and patterns',
        role_tag: 'Frontend',
        difficulty: 'Advanced',
        image: 'https://example.com/course2.jpg',
        skills: ['React', 'JavaScript', 'TypeScript'],
        duration: '8 weeks',
        instructor: 'Jane Smith',
        price: 0.0,
        rating: 4.9,
        total_reviews: 200,
        category: 'Web Development',
        level: 'Advanced',
        is_premium: false
      },
      {
        title: 'Python for AI/ML',
        description: 'Deep dive into Python for artificial intelligence and machine learning',
        role_tag: 'AI',
        difficulty: 'Intermediate',
        image: 'https://example.com/course3.jpg',
        skills: ['Python', 'TensorFlow', 'NumPy'],
        duration: '10 weeks',
        instructor: 'Dr. Alex Kumar',
        price: 0.0,
        rating: 4.7,
        total_reviews: 150,
        category: 'AI/ML',
        level: 'Intermediate'
      }
    ];
    
    console.log('Courses sample structure:', sampleCourses[0]);
    
    // === SAMPLE OPPORTUNITIES ===
    const opportunitiesCollection = db.collection('opportunities');
    
    const sampleOpportunities = [
      {
        title: 'Summer 2024 Hackathon',
        organization: 'TechCorp Innovation Labs',
        type: 'Hackathon',
        description: 'Build innovative solutions to real-world problems. Win prizes and internship offers!',
        location: 'Remote, Online',
        deadline: new Date('2024-06-30T23:59:59Z'),
        applicantsCount: 250,
        createdAt: new Date('2024-05-01T10:00:00Z'),
        createdBy: new ObjectId(), // institution_id
        institution_id: new ObjectId().toString(),
        status: 'active',
        skills: ['Full Stack', 'Problem Solving'],
        stages: [
          {
            name: 'Registration',
            type: 'REGISTRATION',
            deadline: '2024-06-15T23:59:59Z'
          },
          {
            name: 'Submission',
            type: 'SUBMISSION',
            deadline: '2024-07-20T23:59:59Z'
          },
          {
            name: 'Evaluation',
            type: 'EVALUATION',
            deadline: '2024-07-27T23:59:59Z'
          }
        ]
      },
      {
        title: 'Summer Internship - Backend Developer',
        organization: 'StartUp XYZ',
        type: 'Internship',
        description: 'Join our backend team and work on scalable systems',
        location: 'Bangalore, India',
        deadline: new Date('2024-06-20T23:59:59Z'),
        applicantsCount: 120,
        createdAt: new Date('2024-04-20T14:30:00Z'),
        createdBy: new ObjectId(),
        institution_id: new ObjectId().toString(),
        status: 'active',
        skills: ['Node.js', 'MongoDB', 'REST APIs']
      },
      {
        title: 'AI/ML Competition 2024',
        organization: 'Data Science Forum',
        type: 'Competition',
        description: 'Solve challenging data science problems',
        location: 'Online',
        deadline: new Date('2024-07-10T23:59:59Z'),
        applicantsCount: 85,
        createdAt: new Date('2024-05-05T09:15:00Z'),
        createdBy: new ObjectId(),
        institution_id: new ObjectId().toString(),
        status: 'active',
        skills: ['Python', 'Machine Learning', 'Data Analysis']
      }
    ];
    
    console.log('Opportunities sample structure:', sampleOpportunities[0]);
    
    // === SAMPLE OPPORTUNITY APPLICATIONS ===
    const applicationsCollection = db.collection('opportunity_applications');
    
    const sampleApplications = [
      {
        opportunity_id: new ObjectId(),
        user_id: new ObjectId().toString(),
        name: 'John Doe',
        email: 'john@example.com',
        resume_url: 'https://example.com/resumes/john.pdf',
        interest_reason: 'Excited about building innovative solutions',
        status: 'pending',
        applied_at: new Date('2024-05-20T10:30:00Z')
      },
      {
        opportunity_id: new ObjectId(),
        user_id: new ObjectId().toString(),
        name: 'Jane Smith',
        email: 'jane@example.com',
        resume_url: 'https://example.com/resumes/jane.pdf',
        interest_reason: 'Looking forward to learning from industry experts',
        status: 'accepted',
        applied_at: new Date('2024-05-18T14:15:00Z')
      }
    ];
    
    console.log('Opportunity Applications sample structure:', sampleApplications[0]);
    
    // Print migration instructions
    console.log('\n=== MIGRATION INSTRUCTIONS ===\n');
    console.log('1. Export data from Python backend MongoDB:');
    console.log('   mongoexport --uri "<python_mongo_url>" --collection ads --out ads.json');
    console.log('   mongoexport --uri "<python_mongo_url>" --collection courses --out courses.json');
    console.log('   mongoexport --uri "<python_mongo_url>" --collection opportunities --out opportunities.json');
    console.log('   mongoexport --uri "<python_mongo_url>" --collection opportunity_applications --out opportunities_applications.json');
    console.log('\n2. Import into Node backend MongoDB:');
    console.log('   mongoimport --uri "<node_mongo_url>" --collection ads --file ads.json');
    console.log('   mongoimport --uri "<node_mongo_url>" --collection courses --file courses.json');
    console.log('   mongoimport --uri "<node_mongo_url>" --collection opportunities --file opportunities.json');
    console.log('   mongoimport --uri "<node_mongo_url>" --collection opportunity_applications --file opportunities_applications.json');
    console.log('\n3. Or use MongoDB Compass to manually transfer collections');
    console.log('\n=== EXPECTED COLLECTION STRUCTURES ===\n');
    console.log('Ads:', JSON.stringify(sampleAds[0], null, 2));
    console.log('\nCourses:', JSON.stringify(sampleCourses[0], null, 2));
    console.log('\nOpportunities:', JSON.stringify(sampleOpportunities[0], null, 2));
    console.log('\nOpportunity Applications:', JSON.stringify(sampleApplications[0], null, 2));
    
  } finally {
    await client.close();
  }
}

// Run if executed directly
if (require.main === module) {
  seedSampleData().catch(console.error);
}

module.exports = { seedSampleData };
