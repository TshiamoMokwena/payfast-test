import express from "express";
import bodyParser from "body-parser";
import cors from "cors";
import crypto from "crypto";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(cors());
app.use(bodyParser.json());

const {
  PAYFAST_MERCHANT_ID,
  PAYFAST_MERCHANT_KEY,
  PAYFAST_RETURN_URL,
  PAYFAST_CANCEL_URL,
  PAYFAST_NOTIFY_URL,
  PAYFAST_PASSPHRASE,
  PORT,
} = process.env;

// Simple signature generator
const generateSignature = (data, passphrase = null) => {
  // Create parameter string in the order PayFast expects
  const params = [
    'merchant_id', 'merchant_key', 'return_url', 'cancel_url', 
    'notify_url', 'name_first', 'name_last', 'email_address',
    'cell_number', 'm_payment_id', 'amount', 'item_name', 
    'item_description', 'custom_int1', 'custom_int2', 'custom_int3', 
    'custom_int4', 'custom_int5', 'custom_str1', 'custom_str2', 
    'custom_str3', 'custom_str4', 'custom_str5', 'email_confirmation',
    'confirmation_address', 'payment_method'
  ];

  let pfOutput = "";

  // Build the parameter string in correct order
  for (const key of params) {
    if (data[key] && data[key] !== "") {
      pfOutput += `${key}=${encodeURIComponent(data[key].trim()).replace(/%20/g, "+")}&`;
    }
  }

  // Remove trailing '&'
  let getString = pfOutput.slice(0, -1);

  // Add passphrase if provided
  if (passphrase && passphrase.trim() !== "") {
    getString += `&passphrase=${encodeURIComponent(passphrase.trim()).replace(/%20/g, "+")}`;
  }

  // Generate MD5 hash
  return crypto.createHash("md5").update(getString).digest("hex");
};

// Routes
app.get("/", (req, res) => {
  res.send("✅ PayFast API Running");
});

// Create payment endpoint
app.post("/api/payfast/pay", (req, res) => {
  try {
    const { amount, item_name, email_address } = req.body;

    // Payment data with required fields
    const paymentData = {
      merchant_id: PAYFAST_MERCHANT_ID,
      merchant_key: PAYFAST_MERCHANT_KEY,
      return_url: PAYFAST_RETURN_URL,
      cancel_url: PAYFAST_CANCEL_URL,
      notify_url: PAYFAST_NOTIFY_URL,
      amount: parseFloat(amount || "100.00").toFixed(2),
      item_name: item_name || "Test Product",
      email_address: email_address || "test@example.com",
      m_payment_id: `order-${Date.now()}`,
    };

    // Generate signature
    const signature = generateSignature(paymentData, PAYFAST_PASSPHRASE);

    // Build redirect URL
    const baseUrl = "https://sandbox.payfast.co.za/eng/process";
    const queryParams = new URLSearchParams();
    
    // Add all payment data parameters
    Object.keys(paymentData).forEach(key => {
      queryParams.append(key, paymentData[key]);
    });
    queryParams.append('signature', signature);

    const redirectUrl = `${baseUrl}?${queryParams.toString()}`;

    res.json({
      success: true,
      message: "PayFast redirect URL generated",
      redirectUrl,
      debug: {
        signature,
        paymentData
      }
    });

  } catch (error) {
    console.error("Payment error:", error);
    res.status(500).json({
      success: false,
      error: "Failed to generate payment URL"
    });
  }
});

// Verify signature endpoint
app.post("/api/payfast/verify", (req, res) => {
  try {
    const data = { ...req.body };
    const submittedSignature = data.signature;
    
    // Remove signature before regenerating
    delete data.signature;

    // Regenerate signature to verify
    const generatedSignature = generateSignature(data, PAYFAST_PASSPHRASE);
    const isValid = submittedSignature === generatedSignature;

    res.json({
      valid: isValid,
      submittedSignature,
      generatedSignature,
      match: isValid ? "✅ Signatures match" : "❌ Signatures don't match"
    });

  } catch (error) {
    console.error("Verification error:", error);
    res.status(500).json({
      error: "Signature verification failed"
    });
  }
});

// ITN (Instant Transaction Notification) endpoint
app.post("/api/payfast/itn", (req, res) => {
  try {
    const itnData = { ...req.body };
    const submittedSignature = itnData.signature;
    
    console.log("📦 ITN Received:", itnData);

    // Verify ITN signature
    delete itnData.signature;
    const generatedSignature = generateSignature(itnData, PAYFAST_PASSPHRASE);
    const isValid = submittedSignature === generatedSignature;

    if (isValid) {
      console.log("✅ ITN Signature verified");
      // Process successful payment here
      // Update your database, send confirmation email, etc.
      
      res.status(200).send("ITN processed successfully");
    } else {
      console.log("❌ ITN Signature invalid");
      res.status(400).send("Invalid ITN signature");
    }

  } catch (error) {
    console.error("ITN processing error:", error);
    res.status(500).send("ITN processing failed");
  }
});

// Test endpoint to debug signature generation
app.get("/api/payfast/test", (req, res) => {
  const testData = {
    merchant_id: PAYFAST_MERCHANT_ID,
    merchant_key: PAYFAST_MERCHANT_KEY,
    return_url: PAYFAST_RETURN_URL,
    cancel_url: PAYFAST_CANCEL_URL,
    notify_url: PAYFAST_NOTIFY_URL,
    amount: "100.00",
    item_name: "Test Product",
    email_address: "test@example.com",
    m_payment_id: `test-${Date.now()}`,
  };

  const signature = generateSignature(testData, PAYFAST_PASSPHRASE);

  res.json({
    testData,
    signature,
    note: "Use this data to test against PayFast sandbox"
  });
});

app.listen(PORT || 5000, () => {
  console.log(`✅ Server running on http://localhost:${PORT || 5000}`);
  console.log(`🛒 PayFast endpoints:`);
  console.log(`   POST /api/payfast/pay - Create payment`);
  console.log(`   POST /api/payfast/verify - Verify signature`);
  console.log(`   POST /api/payfast/itn - Handle ITN callbacks`);
  console.log(`   GET /api/payfast/test - Test signature generation`);
});