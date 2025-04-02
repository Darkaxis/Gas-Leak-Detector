// filepath: /d:/Capstone/index.js
import express from 'express';
import dotenv from 'dotenv'

import monitorRoutes from './routes/monitor.js'
import userRoutes from './routes/users.js'
import authMiddleware from './middleware/user.js'

// Load environment variables from .env file
dotenv.config();

const app = express();
const port = process.env.PORT || 3000;


app.use(express.json());

// Use the monitor routes
app.use('/monitor' ,monitorRoutes);

app.use('/users', userRoutes);

// Start the server
app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});