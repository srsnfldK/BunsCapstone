//PantrySync Firebase imports
import { initializeApp } from
    "https://www.gstatic.com/firebasejs/12.4.0/firebase-app.js";

import {
    getAuth,
    onAuthStateChanged,
    signOut
} from
    "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";

// PantrySync Firebase configuration
    const firebaseConfig = {
      apiKey: "AIzaSyDMa6TXMIInBlf9w7HzI2Bc_sBMpj_bmp4",
      authDomain: "pantrysync-62d6b.firebaseapp.com",
      projectId: "pantrysync-62d6b",
      storageBucket: "pantrysync-62d6b.firebasestorage.app",
      messagingSenderId: "170861286787",
      appId: "1:170861286787:web:4fbd2e3f468a1817e8d2b6",
      measurementId: "G-XQL314QS46"
    };

//connecting and authenticating with firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

//function for loading backend ingredient data into frontend
async function loadIngredients(user) {
    const tableBody = document.getElementById("ingredients-body");

    if (!tableBody) {
        return;
    }

    //temp firebase token
    const token = await user.getIdToken();

    const response = await fetch("/api/ingredients", {
        headers: {
            Authorization: "Bearer " + token
        }
    });

    const ingredients = await response.json();

    if (!response.ok) {
        throw new Error(ingredients.error);
    }

    tableBody.replaceChildren();

    //ingredient dropdown for stock form
    const stockSelect = document.getElementById("stock-ingredient");

    if (stockSelect) {

        stockSelect.replaceChildren();

        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Select an ingredient";
        placeholder.disabled = true;
        placeholder.selected = true;

        stockSelect.appendChild(placeholder);

        // Add every database ingredient to the dropdown.
        ingredients.forEach((ingredient) => {
            const option = document.createElement("option");

            option.value = ingredient.id;
            option.textContent =
                `${ingredient.name} (${ingredient.quantity} ${ingredient.unit})`;

            stockSelect.appendChild(option);
        });

    //ingredient dropdown for edit stock form
    const editSelect = document.getElementById("edit-stock-ingredient");

    if (editSelect) {
        editSelect.replaceChildren();

        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Select an ingredient";
        placeholder.disabled = true;
        placeholder.selected = true;

        editSelect.appendChild(placeholder);

        ingredients.forEach((ingredient) => {
            const option = document.createElement("option");

            option.value = ingredient.id;
            option.textContent =
                `${ingredient.name} (${ingredient.quantity} ${ingredient.unit})`;

            editSelect.appendChild(option);
    });
}
    }

    //creating row for each ingredient
    ingredients.forEach((ingredient) => {
        const row = document.createElement("tr");

        [
            ingredient.id,
            ingredient.name,
            ingredient.quantity,
            ingredient.unit
        ].forEach((value) => {
            const cell = document.createElement("td");
            cell.textContent = value ?? "";
            row.appendChild(cell);
        });

        tableBody.appendChild(row);
    });
}

//new ingredients function
const newIngredientForm = document.getElementById("new-ingredient-form");
if(newIngredientForm){

    newIngredientForm.addEventListener("submit", async (event) => {

        event.preventDefault();
        const messageElement = document.getElementById("new-ingredient-message");
        const user = auth.currentUser;

        if (!user) {
            messageElement.textContent = "You must be logged in to add an ingredient.";
            return;
        }

        //reading values entered in the form
        const name = document.getElementById("new-ingredient-name").value.trim();
        const quantity = Number(document.getElementById("new-stock-quantity").value);
        const unit = document.getElementById("new-ingredient-unit").value;

        //read description
        const description = document
        .getElementById("new-ingredient-description")
        .value
        .trim() || null;

        // Read the reorder level
        const reorderLevel = Number(document.getElementById("new-ingredient-reorder-level").value
);

        //backend auth with firebase
        try{

            const token = await user.getIdToken();

            const response = await fetch("/api/ingredients", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer " + token
                },
                body: JSON.stringify({ name, quantity, unit, description,
                reorder_level: reorderLevel, inventory_id: 1 })
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error);
            }

            messageElement.textContent = "Ingredient added successfully!";
            newIngredientForm.reset();
            await loadIngredients(user);

        }catch (error) {
            console.error("Error adding ingredient:", error);
            messageElement.textContent = error.message;
        }
    });

}

//A stock form handler
const stockForm = document.getElementById("add-stock-form");
if (stockForm) {
    stockForm.addEventListener("submit", async (event) => {

        event.preventDefault();
        const messageElement = document.getElementById("stock-message");
        const user = auth.currentUser;

        if (!user) {
            messageElement.textContent =
                "You must be logged in to edit inventory.";
            return;
        }

        // Read the selected ingredient and submitted values.
        const ingredientId = document.getElementById("stock-ingredient").value;
        const quantityChange = Number(document.getElementById("stock-quantity").value);
        const unit = document.getElementById("stock-unit").value;

        //backend auth with firebase
        try {

            const token = await user.getIdToken();

            // Sending the stock update to the backend.
            const response = await fetch(
                `/api/ingredients/${ingredientId}/stock`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: "Bearer " + token
                    },
                    body: JSON.stringify({quantity_change: quantityChange,unit})
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error);
            }

            messageElement.textContent = "Stock added successfully!";

            stockForm.reset();

            await loadIngredients(user);
        } catch (error) {
            console.error("Error adding stock:", error);
            messageElement.textContent = error.message;
        }
    });
}

// keeps loaded recipes available
let recipeCache = [];

// gets recipes from backend
async function loadRecipes(user) {
    const recipesList = document.getElementById("recipes-list");

    if (!recipesList) {
        return;
    }

    const token = await user.getIdToken();

    const response = await fetch("/api/recipes", {
        headers: {
            Authorization: "Bearer " + token
        }
    });

    const recipes = await response.json();
    if (!response.ok) {
        throw new Error(recipes.error);
    }

    recipesList.replaceChildren();

    recipes.forEach((recipe) => {
        const article = document.createElement("article");

        const title = document.createElement("h3");
        title.textContent = recipe.name;

        const ingredientsHeading = document.createElement("h4");
        ingredientsHeading.textContent = "Ingredients";

        const ingredients = document.createElement("p");
        ingredients.textContent = recipe.ingredients_text;
        ingredients.style.whiteSpace = "pre-line";

        const directionsHeading = document.createElement("h4");
        directionsHeading.textContent = "Directions";

        const directions = document.createElement("p");
        directions.textContent = recipe.instructions;
        directions.style.whiteSpace = "pre-line";

        article.append(title, ingredientsHeading, ingredients, directionsHeading, directions);

        recipesList.appendChild(article);
    });

    // Save the recipes so the edit form can find the selected recipe.
    recipeCache = recipes;

    const editSelect =
        document.getElementById("edit-recipe-select");

    if(editSelect){
        editSelect.replaceChildren();

        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Select a recipe";
        placeholder.disabled = true;
        placeholder.selected = true;

        editSelect.appendChild(placeholder);

        recipes.forEach((recipe) => {
            const option = document.createElement("option");

            option.value = recipe.id;
            option.textContent = recipe.name;

            editSelect.appendChild(option);
        });
    }
}

// recipe form handler
const recipeForm = document.getElementById("recipe-form");

if (recipeForm) {
    recipeForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const messageElement =
            document.getElementById("recipe-message");

        const user = auth.currentUser;

        if (!user) {
            messageElement.textContent =
                "You must be logged in to save a recipe.";
            return;
        }

        const name =
            document.getElementById("recipe-name").value.trim();

        const ingredientsText =
            document.getElementById("recipe-ingredients").value.trim();

        const directions =
            document.getElementById("recipe-directions").value.trim();

        try {
            const token = await user.getIdToken();

            const response = await fetch("/api/recipes", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer " + token
                },
                body: JSON.stringify({
                    name,
                    ingredients_text: ingredientsText,
                    instructions: directions
                })
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error);
            }

            messageElement.textContent =
                "Recipe saved successfully!";

            recipeForm.reset();

            await loadRecipes(user);
        } catch (error) {
            console.error("Error saving recipe:", error);
            messageElement.textContent = error.message;
        }
    });
}

onAuthStateChanged(auth, async (user) => {
    const authLink = document.getElementById("auth-link");
    const authStatus = document.getElementById("auth-status");
    const ingredientTable = document.getElementById("ingredients-body");

    const stockSection = document.getElementById("add-stock");
    const editStockSection = document.getElementById("edit-stock");
    const newIngredientSection = document.getElementById("new-ingredient");

    const recipeCreateSection = document.getElementById("recipe-create");
    const recipeEditSection =
        document.getElementById("recipe-edit");

    if (authLink) {
        authLink.onclick = null;
        authLink.textContent = user ? "Logout" : "Login";
        authLink.href = user ? "#" : "/login.html";

        if (user) {
            authLink.onclick = async (event) => {
                event.preventDefault();
                await signOut(auth);
                window.location.href = "/login.html";
            };
        }
    }

    if (authStatus) {
        authStatus.textContent = user
            ? `Signed in as ${user.email}`
            : "Please log in to view ingredients.";
    }

    if (stockSection) stockSection.hidden = !user;
    if (editStockSection) {editStockSection.hidden = !user;}
    if (newIngredientSection) newIngredientSection.hidden = !user;
    if (recipeCreateSection) recipeCreateSection.hidden = !user;
    if (recipeEditSection) recipeEditSection.hidden = !user;
    if (!user && ingredientTable) {
        ingredientTable.innerHTML =
            '<tr><td colspan="4">Please log in to view ingredients.</td></tr>';
    }
    if (!user) {
        console.log("No Firebase user is logged in.");
        return;
    }

    try {
        //will not load ingredients if user is not logged in, will throw error
        await loadIngredients(user);
        await loadRecipes(user);
    } catch (error) {
        console.error("Error loading ingredients:", error);

        const tableBody = document.getElementById("ingredients-body");

        if (tableBody) {
            tableBody.innerHTML =
                "<tr><td colspan='4'>Could not load ingredients.</td></tr>";
        }
    }
});

//edit recipe handler
const editRecipeSelect =
    document.getElementById("edit-recipe-select");

if (editRecipeSelect) {
    editRecipeSelect.addEventListener("change", () => {
        const selectedRecipe = recipeCache.find(
            (recipe) =>
                String(recipe.id) === editRecipeSelect.value
        );

        if (!selectedRecipe) {
            return;
        }

        document.getElementById("edit-recipe-name").value =
            selectedRecipe.name ?? "";

        document.getElementById("edit-recipe-description").value =
            selectedRecipe.description ?? "";

        document.getElementById("edit-recipe-servings").value =
            selectedRecipe.servings ?? 1;

        document.getElementById("edit-recipe-ingredients").value =
            selectedRecipe.ingredients_text ?? "";

        document.getElementById("edit-recipe-directions").value =
            selectedRecipe.instructions ?? "";
    });
}

//submitting edited recipe to backend
const editRecipeForm =
    document.getElementById("edit-recipe-form");

if (editRecipeForm) {
    editRecipeForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const messageElement =
            document.getElementById("edit-recipe-message");

        const user = auth.currentUser;

        if (!user) {
            messageElement.textContent =
                "You must be logged in to edit recipes.";
            return;
        }

        const recipeId =
            document.getElementById("edit-recipe-select").value;

        const name =
            document.getElementById("edit-recipe-name").value.trim();

        const description =
            document
                .getElementById("edit-recipe-description")
                .value.trim() || null;

        const servings = Number(
            document.getElementById("edit-recipe-servings").value
        );

        const ingredientsText =
            document
                .getElementById("edit-recipe-ingredients")
                .value.trim();

        const directions =
            document
                .getElementById("edit-recipe-directions")
                .value.trim();

        try {
            const token = await user.getIdToken();

            const response = await fetch(
                `/api/recipes/${recipeId}`,
                {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: "Bearer " + token
                    },
                    body: JSON.stringify({
                        name,
                        description,
                        servings,
                        ingredients_text: ingredientsText,
                        instructions: directions
                    })
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error);
            }

            messageElement.textContent =
                "Recipe updated successfully!";

            await loadRecipes(user);
        } catch (error) {
            console.error("Error updating recipe:", error);
            messageElement.textContent = error.message;
        }
    });
}

// replacing existing stock amount
const editStockForm =
    document.getElementById("edit-stock-form");

if (editStockForm) {
    editStockForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const messageElement =
            document.getElementById("edit-stock-message");

        const user = auth.currentUser;

        if (!user) {
            messageElement.textContent =
                "You must be logged in to edit stock.";
            return;
        }

        const ingredientId =
            document.getElementById("edit-stock-ingredient").value;

        const quantity = Number(
            document.getElementById("edit-stock-quantity").value
        );

        try {
            const token = await user.getIdToken();

            const response = await fetch(
                `/api/ingredients/${ingredientId}/stock`,
                {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: "Bearer " + token
                    },
                    body: JSON.stringify({
                        quantity,
                        notes: "Manual stock edit"
                    })
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error);
            }

            messageElement.textContent =
                "Stock updated successfully!";

            editStockForm.reset();

            // Refresh the inventory table.
            await loadIngredients(user);
        } catch (error) {
            console.error("Error editing stock:", error);
            messageElement.textContent = error.message;
        }
    });
}
