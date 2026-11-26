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
    const Service = database.collection("services");

    

app.get( "/" , (req,res)=>{
  res.send("This is Handigo Server ")
})



app.post("/service", async (req, res) => {
  try {
    const ServiceData = req.body;

    if (!ServiceData || typeof ServiceData !== "object" || Array.isArray(ServiceData)) {
      return res.status(400).send({
        success: false,
        message: "Invalid Service details",
      });
    }

    ServiceData.TechnicianEmail = String(req.user?.email ?? "").toLowerCase();
    ServiceData.TechnicianName = req.user?.name || ServiceData.hostName || "";
    ServiceData.rating = 0;
    ServiceData.reviewCount = 0;

    const result = await Service.insertOne(ServiceData);

    res.status(201).send({
      success: true,
      message: "Service added successfully",
      result,
    });

    console.log(result);
  } catch (error) {
    console.error(error);

    res.status(500).send({
      success: false,
      message: "Failed to add Service",
    });
  }
});


if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`Server running on port ${port}`)
  })
}


export default app;