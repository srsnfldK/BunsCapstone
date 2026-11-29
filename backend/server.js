require("dotenv").config();

const express = require("express");
const path = require("path");
const db = require("./db");
const verifyToken = require("./authMiddleware");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Serve frontend files
app.use(express.static(path.join(__dirname, "../frontend")));

// PantrySync homepage
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/index.html"));
});

// Firebase login test page
app.get("/login-test.html", (req, res) => {
  res.sendFile(path.join(__dirname, "login-test.html"));
});

// Frontend ingredients page
app.get("/ingredients", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/ingredients.html"));
});

// Frontend recipes page
app.get("/recipes", (req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/recipes.html"));
});

// Get ingredients from MySQL (Firebase login required)
async function getIngredients(req, res) {
  try {
    const [ingredients] = await db.query(
      `SELECT
        ingredient_id AS id,
        inventory_id,
        name,
        quantity,
        unit,
        reorder_level,
        description
       FROM ingredient
       ORDER BY ingredient_id`
    );

    res.json(ingredients);
  } catch (error) {
    console.error("Error loading ingredients:", error.message);
    res.status(500).json({
      error: "Unable to load ingredients."
    });
  }
}

// Get recipes from MySQL (Firebase login required)
async function getRecipes(req, res) {
  try {
      const [recipes] = await db.query(
        `SELECT
            recipe_id AS id,
            name,
            description,
            ingredients_text,
            instructions,
            servings,
            created_at
          FROM recipe
          ORDER BY recipe_id DESC`
      );

      res.json(recipes);
    } catch (error) {
      console.error("Error loading recipes:", error.message);

      res.status(500).json({
        error: "Unable to load recipes."
      });
    }
}

// Saving user input recipe
async function saveRecipe(req, res) {
  const { name, ingredients_text, instructions, servings } = req.body;

  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof ingredients_text !== "string" ||
    !ingredients_text.trim() ||
    typeof instructions !== "string" ||
    !instructions.trim()
  ) {
    return res.status(400).json({
      error: "Recipe name, ingredients and directions are required."
    });
  }

  try {
    const [result] = await db.execute(
      `INSERT INTO recipe
       (name, description, ingredients_text, instructions, servings, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name.trim(), null, ingredients_text.trim(), instructions.trim(), 1, 1]
    );

    res.status(201).json({
      message: "Recipe saved successfully.",
      recipe_id: result.insertId
    });
  }catch (error) {
    console.error("Error saving recipe:", error.message);
    res.status(500).json({
      error: "Unable to save recipe."
      });
  }
}

// Updating recipe edits
async function updateRecipe(req, res){

  const recipeId = Number(req.params.id);

  const {name, description = null, ingredients_text, instructions, servings} = req.body;
  
  if(
    !Number.isInteger(recipeId) ||
    recipeId < 1 ||
    typeof name !== "string" ||
    !name.trim() ||
    typeof ingredients_text !== "string" ||
    !ingredients_text.trim() ||
    typeof instructions !== "string" ||
    !instructions.trim() ||
    (description !== null && typeof description !== "string") ||
    !Number.isInteger(servings) ||
    servings < 1
  ) {
    return res.status(400).json({
      error: "Invalid recipe data provided."
    });
  }

  try{
    const [result] = await db.execute(
      `UPDATE recipe
        SET name = ?, description = ?, ingredients_text = ?, instructions = ?, servings = ?
        WHERE recipe_id = ?`,
      [name.trim(), description ? description.trim() : null, ingredients_text.trim(), instructions.trim(), servings, recipeId]
    );

    if(result.affectedRows === 0){
      return res.status(404).json({
        error: "Recipe not found."
      });
    }

    res.json({
      message: "Recipe updated successfully."
    });

  }catch(error){
    console.error("Error updating recipe:", error.message);
    res.status(500).json({
      error: "Unable to update recipe."
    });
  }
}


// API route for ingredients
app.get("/api/ingredients", verifyToken, getIngredients);



// Add an ingredient to MySQL (Firebase login required)
async function addIngredient(req, res) {
  const { name, quantity, unit, description = null,
  reorder_level = 0, inventory_id = 1 } = req.body;

  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof quantity !== "number" ||
    !Number.isFinite(quantity) ||
    quantity < 0 ||
    typeof unit !== "string" ||
    !unit.trim() ||
    !Number.isInteger(inventory_id) ||
    inventory_id < 1
  ) {
    return res.status(400).json({
      error: "Valid name, quantity, unit, and inventory_id are required."
    });
  }

  try{

    const connection = await db.getConnection();

    try {

      await connection.beginTransaction();

      const [result] = await connection.execute(
        `INSERT INTO ingredient
         (inventory_id, name, quantity, unit, reorder_level, description)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [inventory_id, name.trim(), quantity, unit.trim(), reorder_level, description]
      );

      if (quantity > 0) {
        await connection.execute(
          `INSERT INTO inventory_transaction
           (inventory_id, ingredient_id, user_id, type, quantity_change, notes)
           VALUES (?, ?, ?, 'add', ?, ?)`,
          [inventory_id, result.insertId, 1, quantity, "Initial stock"]
        );
      }

      await connection.commit();

      res.status(201).json({
        id: result.insertId,
        inventory_id,
        name: name.trim(),
        quantity,
        unit: unit.trim(),
        reorder_level,
        description
      });
    } catch (error) {

      await connection.rollback();
      throw error;

    }finally {

      connection.release();

    }
  }catch (error){

    console.error("Error adding ingredient:", error.message);

    if (error.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(400).json({
        error: "The specified inventory_id does not exist."
      });
    }

    res.status(500).json({
      error: "An error occurred while adding the ingredient."
    });
  }
}

// Adding stock to existing ingredient in SQL database (Firebase login required)
async function addStock(req, res){

    //reading ingredient ID
    const ingredientId = Number(req.params.id);
    const {quantity_change, unit, notes = ""} = req.body;

    //Validating input
    if (
    !Number.isInteger(ingredientId) ||
    ingredientId < 1 ||
    typeof quantity_change !== "number" ||
    !Number.isFinite(quantity_change) ||
    quantity_change <= 0 ||
    typeof unit !== "string" ||
    !unit.trim()
  ) {
    return res.status(400).json({
      error: "Invalid ingredient, quantity, or unit provided."
    });
  }

  const connection = await db.getConnection();

  try{

    await connection.beginTransaction();

    //finds the ingredient
    const [ingredients] = await connection.execute(
      `SELECT inventory_id, unit
       FROM ingredient
       WHERE ingredient_id = ?
       FOR UPDATE`,
      [ingredientId]
    );

    //if ingredient isn't found
    if (ingredients.length === 0) {
      await connection.rollback();

      return res.status(404).json({
        error: "Ingredient not found."
      });
    }

    const ingredient = ingredients[0];

    //TO BE CHANGED: add functionality for unit conversion
    //(current functionality) units must match
    if (ingredient.unit !== unit) {
      await connection.rollback();

      return res.status(400).json({
        error: `Incorrect unit.This ingredient uses ${ingredient.unit}.`
      });
    }

    //adding inputted stock
    await connection.execute(
      `UPDATE ingredient
       SET quantity = quantity + ?
       WHERE ingredient_id = ?`,
      [quantity_change, ingredientId]
    );

    //adding to transaction history
    const [transactionResult] = await connection.execute(
      `INSERT INTO inventory_transaction
      (inventory_id, ingredient_id, user_id, type, quantity_change, notes)
      VALUES (?, ?, ?, 'add', ?, ?)`,
    [
      ingredient.inventory_id,
      ingredientId,
      1,
      quantity_change,
      notes
    ]
  );

  // Print the new transaction ID in the backend terminal.
  console.log(
    "Transaction inserted:",
    transactionResult.insertId
  );

    //Saves quantity update to database
    await connection.commit();

    res.json({
        message: "Successfully added stock to ingredient.",
        ingredient_id: ingredientId,
        quantity_added: quantity_change
    });
  }catch(error){

    //Undos update if there is an error at any point of transaction
    await connection.rollback();
    console.error("Error adding stock:", error.message);
    res.status(500).json({
        error: "An error occurred while adding stock."
    });

  }finally{
    connection.release()
  }
}

// Replaces the current stock quantity.
async function editStock(req, res) {
  const ingredientID = Number(req.params.id);
  const {
    quantity,
    notes = "Manual adjustment of stock"
  } = req.body;

  if (
    !Number.isInteger(ingredientID) ||
    ingredientID < 1 ||
    typeof quantity !== "number" ||
    !Number.isFinite(quantity) ||
    quantity < 0
  ) {
    return res.status(400).json({
      error: "Invalid ingredient ID or quantity provided."
    });
  }

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      `SELECT inventory_id, quantity, unit
       FROM ingredient
       WHERE ingredient_id = ?
       FOR UPDATE`,
      [ingredientID]
    );

    if (rows.length === 0) {
      await connection.rollback();

      return res.status(404).json({
        error: "Ingredient not found."
      });
    }

    const ingredient = rows[0];
    const oldQuantity = Number(ingredient.quantity);
    const quantityChange = quantity - oldQuantity;

    // Replace the existing quantity.
    await connection.execute(
      `UPDATE ingredient
       SET quantity = ?
       WHERE ingredient_id = ?`,
      [quantity, ingredientID]
    );

    // Record the change in transaction history.
    if (quantityChange !== 0) {
      await connection.execute(
        `INSERT INTO inventory_transaction
        (inventory_id, ingredient_id, user_id, type, quantity_change, notes)
        VALUES (?, ?, ?, 'adjustment', ?, ?)`,
        [
          ingredient.inventory_id,
          ingredientID,
          1,
          quantityChange,
          notes
        ]
      );
    }

    await connection.commit();

    res.json({
      message: "Successfully updated stock.",
      ingredient_id: ingredientID,
      old_quantity: oldQuantity,
      new_quantity: quantity,
      quantity_change: quantityChange,
      unit: ingredient.unit
    });
  } catch (error) {
    await connection.rollback();

    console.error("Error editing stock:", error.message);

    res.status(500).json({
      error: "Unable to edit stock."
    });
  } finally {
    connection.release();
  }
}

// API routes

app.post("/api/ingredients", verifyToken, addIngredient);

//adding stock to ingredient
app.post("/api/ingredients/:id/stock", verifyToken, addStock);

//editing stock of ingredient
app.put("/api/ingredients/:id/stock", verifyToken, editStock);

// Keep the original POST route for compatibility
app.post("/ingredients", verifyToken, addIngredient);

// getting recipes
app.get("/api/recipes", verifyToken, getRecipes);

//adding recipes
app.post("/api/recipes", verifyToken, saveRecipe);

// updating recipes
app.put("/api/recipes/:id", verifyToken, updateRecipe);

// Start backend
app.listen(PORT, () => {
  console.log(`PantrySync running at http://localhost:${PORT}`);
});
