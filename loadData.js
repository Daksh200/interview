/**
 * Data loading script for ecommerce database
 * Loads customer and order data from CSV files into PostgreSQL
 */

const fs = require('fs');
const csv = require('csv-parser');
const path = require('path');
const db = require('./db');

// File paths
const USERS_CSV_PATH = path.join(__dirname, 'users.csv');
const ORDERS_CSV_PATH = path.join(__dirname, 'orders.csv');

/**
 * Create database tables if they don't exist
 */
async function createTables() {
  console.log('🔄 Creating database tables...');
  
  try {
    // Create users table
    await db.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        age INTEGER CHECK (age > 0 AND age < 150)
      );
    `);
    
    // Create orders table
    await db.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        product VARCHAR(255) NOT NULL,
        amount DECIMAL(10, 2) NOT NULL CHECK (amount > 0),
        date DATE NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);
    
    console.log('✅ Tables created successfully');
  } catch (error) {
    console.error('❌ Error creating tables:', error.message);
    throw error;
  }
}

/**
 * Clear existing data from tables
 */
async function clearTables() {
  console.log('🧹 Clearing existing data...');
  
  try {
    await db.query('TRUNCATE orders CASCADE');
    await db.query('TRUNCATE users CASCADE');
    console.log('✅ Tables cleared successfully');
  } catch (error) {
    console.error('❌ Error clearing tables:', error.message);
    throw error;
  }
}

/**
 * Read CSV file and return parsed data
 * @param {string} filePath - Path to CSV file
 * @returns {Promise<Array>} Array of parsed objects
 */
function readCSV(filePath) {
  return new Promise((resolve, reject) => {
    const results = [];
    
    fs.createReadStream(filePath)
      .pipe(csv())
      .on('data', (data) => results.push(data))
      .on('end', () => {
    console.log(`📊 Read ${results.length} rows from ${path.basename(filePath)}`);
    resolve(results);
  })
  .on('error', (error) => {
    console.error(`❌ Error reading ${filePath}:`, error.message);
    reject(error);
  });
});
}

/**
 * Insert users into database
 * @param {Array} users - Array of user objects
 */
async function insertUsers(users) {
  console.log('👥 Inserting users...');
  
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const insertQuery = `
      INSERT INTO users (name, email, age) 
      VALUES ($1, $2, $3) 
      RETURNING id;
    `;
    
    const insertedIds = [];
    for (const user of users) {
      const result = await client.query(insertQuery, [
        user.name,
        user.email,
        parseInt(user.age)
      ]);
      insertedIds.push(result.rows[0].id);
    }
    
    await client.query('COMMIT');
    console.log(`✅ Successfully inserted ${insertedIds.length} users`);
    return insertedIds;
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Error inserting users:', error.message);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Insert orders into database
 * @param {Array} orders - Array of order objects
 */
async function insertOrders(orders) {
  console.log('📦 Inserting orders...');
  
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    
    const insertQuery = `
      INSERT INTO orders (user_id, product, amount, date) 
      VALUES ($1, $2, $3, $4);
    `;
    
    let insertedCount = 0;
    for (const order of orders) {
      await client.query(insertQuery, [
        parseInt(order.user_id),
        order.product,
        parseFloat(order.amount),
        order.date
      ]);
      insertedCount++;
    }
    
    await client.query('COMMIT');
    console.log(`✅ Successfully inserted ${insertedCount} orders`);
    return insertedCount;
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Error inserting orders:', error.message);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Verify data insertion by counting rows
 */
async function verifyData() {
  console.log('🔍 Verifying data insertion...');
  
  try {
    const usersResult = await db.query('SELECT COUNT(*) as count FROM users');
    const ordersResult = await db.query('SELECT COUNT(*) as count FROM orders');
    
    console.log(`📊 Users table: ${usersResult.rows[0].count} rows`);
    console.log(`📊 Orders table: ${ordersResult.rows[0].count} rows`);
    
    return {
      users: parseInt(usersResult.rows[0].count),
      orders: parseInt(ordersResult.rows[0].count)
    };
  } catch (error) {
    console.error('❌ Error verifying data:', error.message);
    throw error;
  }
}

/**
 * Main function to run the data loading process
 */
async function main() {
  try {
    const connected = await db.testConnection();
    if (!connected) {
      console.error('Exiting due to database connection failure.');
      process.exit(1);
    }
    
    await createTables();
    await clearTables();
    
    const users = await readCSV(USERS_CSV_PATH);
    const orders = await readCSV(ORDERS_CSV_PATH);
    
    await insertUsers(users);
    await insertOrders(orders);
    
    await verifyData();
  } catch (error) {
    console.error('❌ Error in data loading process:', error.message);
  } finally {
    await db.closeConnection();
  }
}

// Run the main function
main();

