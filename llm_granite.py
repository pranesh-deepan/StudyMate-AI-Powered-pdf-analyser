import os
import torch
from typing import List, Dict, Any, Optional, Union, Generator
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from tqdm import tqdm

class GraniteLLM:
    def __init__(
        self, 
        model_name: str = "ibm-granite/granite-3.3-2b-instruct",
        device: str = None,
        load_in_4bit: bool = True,
        max_new_tokens: int = 1024,
        temperature: float = 0.7,
        top_p: float = 0.9,
        top_k: int = 50,
        repetition_penalty: float = 1.1,
    ):
        """Initialize the Granite LLM wrapper.
        
        Args:
            model_name: Name of the Granite model to use
            device: Device to run the model on ('cuda', 'mps', 'cpu').
                   If None, will use CUDA if available, otherwise CPU.
            load_in_4bit: Whether to load the model in 4-bit quantization
            max_new_tokens: Maximum number of tokens to generate
            temperature: Sampling temperature (higher = more creative, lower = more deterministic)
            top_p: Nucleus sampling parameter
            top_k: Top-k sampling parameter
            repetition_penalty: Penalty for repeating tokens
        """
        # Force CPU usage
        self.device = 'cpu'
        print("Using device: CPU (forced)")
        print(f"PyTorch Version: {torch.__version__}")
        self.model_name = model_name
        self.device = device or ('cuda' if torch.cuda.is_available() else 'mps' if torch.backends.mps.is_available() else 'cpu')
        self.max_new_tokens = max_new_tokens
        self.temperature = temperature
        self.top_p = top_p
        self.top_k = top_k
        self.repetition_penalty = repetition_penalty
        
        print(f"Loading model {model_name} on {self.device}...")
        
        # Configure model loading for CPU
        print("Loading model in FP32 precision for CPU...")
        torch_dtype = torch.float32
        device_map = {"": "cpu"}       
        self.tokenizer = AutoTokenizer.from_pretrained(model_name)
        
        self.model = AutoModelForCausalLM.from_pretrained(
            model_name,
            device_map=device_map,
            torch_dtype=torch_dtype,
            trust_remote_code=True,
        )
        
        print(f"Model {model_name} loaded successfully on {self.device}")
    
    def format_prompt(
        self, 
        query: str, 
        context: Optional[str] = None,
        system_prompt: Optional[str] = None,
    ) -> List[Dict[str, str]]:
        """Format the prompt for the Granite model.
        
        Args:
            query: The user's question or query
            context: Optional context to include in the prompt
            system_prompt: Optional system prompt to guide the model's behavior
            
        Returns:
            Formatted messages list for the chat template
        """
        messages = []
        
        # Add system prompt if provided
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        
        # Add context if provided
        if context:
            messages.append({
                "role": "user", 
                "content": f"Context: {context}\n\nQuestion: {query}"
            })
        else:
            messages.append({"role": "user", "content": query})
            
        return messages
    
    def generate(
        self, 
        query: str, 
        context: Optional[str] = None,
        system_prompt: Optional[str] = None,
        **generation_kwargs
    ) -> str:
        """Generate a response to the query.
        
        Args:
            query: The user's question or query
            context: Optional context to include in the prompt
            system_prompt: Optional system prompt to guide the model's behavior
            **generation_kwargs: Additional generation parameters to override defaults
            
        Returns:
            Generated response text
        """
        # Format the prompt
        messages = self.format_prompt(query, context, system_prompt)
        
        # Apply chat template
        prompt = self.tokenizer.apply_chat_template(
            messages,
            tokenize=False,
            add_generation_prompt=True
        )
        
        # Tokenize the input
        inputs = self.tokenizer(prompt, return_tensors="pt").to(self.device)
        
        # Set default generation parameters
        gen_kwargs = {
            "max_new_tokens": self.max_new_tokens,
            "temperature": self.temperature,
            "top_p": self.top_p,
            "top_k": self.top_k,
            "repetition_penalty": self.repetition_penalty,
            "do_sample": True,
            "pad_token_id": self.tokenizer.eos_token_id,
        }
        
        # Update with any custom generation parameters
        gen_kwargs.update(generation_kwargs)
        
        # Generate the response
        with torch.no_grad():
            outputs = self.model.generate(
                **inputs,
                **gen_kwargs
            )
        
        # Decode the response
        response = self.tokenizer.decode(
            outputs[0][inputs.input_ids.shape[1]:], 
            skip_special_tokens=True
        )
        
        return response.strip()
    
    def generate_stream(
        self, 
        query: str, 
        context: Optional[str] = None,
        system_prompt: Optional[str] = None,
        **generation_kwargs
    ) -> Generator[str, None, None]:
        """Generate a streaming response to the query.
        
        Args:
            query: The user's question or query
            context: Optional context to include in the prompt
            system_prompt: Optional system prompt to guide the model's behavior
            **generation_kwargs: Additional generation parameters to override defaults
            
        Yields:
            Chunks of the generated response
        """
        # Format the prompt
        messages = self.format_prompt(query, context, system_prompt)
        
        # Apply chat template
        prompt = self.tokenizer.apply_chat_template(
            messages,
            tokenize=False,
            add_generation_prompt=True
        )
        
        # Tokenize the input
        inputs = self.tokenizer(prompt, return_tensors="pt").to(self.device)
        
        # Set default generation parameters
        gen_kwargs = {
            "max_new_tokens": self.max_new_tokens,
            "temperature": self.temperature,
            "top_p": self.top_p,
            "top_k": self.top_k,
            "repetition_penalty": self.repetition_penalty,
            "do_sample": True,
            "pad_token_id": self.tokenizer.eos_token_id,
        }
        
        # Update with any custom generation parameters
        gen_kwargs.update(generation_kwargs)
        
        # Generate the response in a streaming fashion
        with torch.no_grad():
            for output in self.model.generate(
                **inputs,
                **{**gen_kwargs, 'return_dict_in_generate': True, 'output_scores': True}
            ):
                # Get the new tokens
                new_tokens = output.sequences[0, inputs.input_ids.shape[1]:]
                
                # If we have new tokens, decode and yield them
                if len(new_tokens) > 0:
                    response = self.tokenizer.decode(new_tokens, skip_special_tokens=True)
                    yield response
    
    # Backward compatibility
    def generate_answer(self, question: str, context: str) -> str:
        """Legacy method for backward compatibility."""
        return self.generate(
            query=question,
            context=context,
            system_prompt="You are a helpful assistant for answering questions about PDF documents.",
            max_new_tokens=256
        )
