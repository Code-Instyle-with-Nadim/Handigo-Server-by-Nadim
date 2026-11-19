import 'dotenv/config'
import express from 'express';
import cors from 'cors';


const app = express();
const port = process.env.BACKEND_URI || 5000;

app.use(cors());
app.use(express.json())

import { MongoClient } from 'mongodb';
const client = new MongoClient(`${process.env.MONGODB_CONNECT_URI}`);
export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}

const HandigoConnect = await connectToMongoDB();
    const database = HandigoConnect.db("Handigo");
    const users = database.collection("users");
    const service = database.collection("service");

    

app.get( "/" , (req,res)=>{
  res.send("This is Hireloop Server ")
})

if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`Server running on port ${port}`)
  })
}


export default app;