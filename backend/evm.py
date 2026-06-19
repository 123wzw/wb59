import hashlib
import json
import re
from typing import Dict, Any, Optional


class SimpleVM:
    def __init__(self):
        self.storage: Dict[str, Any] = {}
        self.memory: Dict[str, Any] = {}
        self.contracts: Dict[str, Dict[str, Any]] = {}
        self.pc = 0

    def reset(self):
        self.memory = {}
        self.pc = 0


class ContractCompiler:
    @staticmethod
    def compile(solidity_like_code: str) -> Dict[str, Any]:
        """
        编译简易Solidity风格代码为字节码
        支持:
        - contract 定义
        - uint256 变量声明
        - function 定义
        - 简单的存储操作 (storage[key] = value)
        - return 语句
        """
        contract_name = ContractCompiler._extract_contract_name(solidity_like_code)
        state_vars = ContractCompiler._extract_state_variables(solidity_like_code)
        functions = ContractCompiler._extract_functions(solidity_like_code)

        bytecode = []
        abi = []

        for func_name, func_body in functions.items():
            is_readonly = 'view' in func_body.get('modifiers', []) or 'pure' in func_body.get('modifiers', [])
            func_abi = {
                'name': func_name,
                'type': 'function',
                'inputs': func_body.get('params', []),
                'outputs': func_body.get('returns', []),
                'stateMutability': 'view' if is_readonly else 'nonpayable'
            }
            abi.append(func_abi)

            opcodes = ContractCompiler._compile_function(func_name, func_body, state_vars)
            bytecode.extend(opcodes)

        return {
            'contract_name': contract_name,
            'bytecode': bytecode,
            'abi': json.dumps(abi),
            'state_variables': state_vars,
            'functions': functions,
            'source_code': solidity_like_code
        }

    @staticmethod
    def _extract_contract_name(code: str) -> str:
        match = re.search(r'contract\s+(\w+)', code)
        return match.group(1) if match else 'Contract'

    @staticmethod
    def _extract_state_variables(code: str) -> Dict[str, str]:
        vars = {}
        matches = re.findall(r'(uint256|string|bool|address)\s+(\w+)\s*;', code)
        for var_type, var_name in matches:
            vars[var_name] = var_type
        return vars

    @staticmethod
    def _extract_functions(code: str) -> Dict[str, Any]:
        functions = {}
        func_pattern = r'function\s+(\w+)\s*\(([^)]*)\)\s*([^{]*)\{([^}]*)\}'
        matches = re.findall(func_pattern, code, re.DOTALL)

        for func_name, params_str, modifiers, body in matches:
            params = []
            if params_str.strip():
                param_matches = re.findall(r'(uint256|string|bool|address)\s+(\w+)', params_str)
                for p_type, p_name in param_matches:
                    params.append({'name': p_name, 'type': p_type})

            return_type = []
            return_match = re.search(r'returns\s*\(([^)]+)\)', modifiers)
            if return_match:
                return_str = return_match.group(1)
                ret_matches = re.findall(r'(uint256|string|bool|address)', return_str)
                for r_type in ret_matches:
                    return_type.append({'name': '', 'type': r_type})

            mod_list = [m.strip() for m in modifiers.split() if m.strip() and 'returns' not in m]

            functions[func_name] = {
                'params': params,
                'modifiers': mod_list,
                'returns': return_type,
                'body': body.strip()
            }

        return functions

    @staticmethod
    def _compile_function(func_name: str, func_body: Dict[str, Any], state_vars: Dict[str, str]) -> list:
        opcodes = [f'FUNC_START:{func_name}']
        body = func_body['body']

        for line in body.split('\n'):
            line = line.strip()
            if not line:
                continue

            if line.startswith('storage['):
                match = re.match(r'storage\s*\[\s*["\']?(\w+)["\']?\s*\]\s*=\s*(.+);', line)
                if match:
                    key, value = match.groups()
                    if value.startswith('msg.sender'):
                        opcodes.append(f'STORE_SENDER:{key}')
                    elif value.startswith('msg.value'):
                        opcodes.append(f'STORE_VALUE:{key}')
                    elif value.startswith('"') or value.startswith("'"):
                        str_val = value.strip('"\';')
                        opcodes.append(f'PUSH:{str_val}')
                        opcodes.append(f'STORE:{key}')
                    else:
                        opcodes.append(f'LOAD_PARAM:{value}')
                        opcodes.append(f'STORE:{key}')

            elif line.startswith('return '):
                return_expr = line[7:].rstrip(';').strip()
                if return_expr.startswith('storage['):
                    match = re.match(r'storage\s*\[\s*["\']?(\w+)["\']?\s*\]', return_expr)
                    if match:
                        key = match.group(1)
                        opcodes.append(f'LOAD:{key}')
                elif return_expr in state_vars:
                    opcodes.append(f'LOAD:{return_expr}')
                elif return_expr.startswith('"') or return_expr.startswith("'"):
                    str_val = return_expr.strip('"\'')
                    opcodes.append(f'PUSH:{str_val}')
                else:
                    opcodes.append(f'LOAD_PARAM:{return_expr}')
                opcodes.append('RETURN')

            elif '=' in line and 'storage' not in line:
                var_match = re.match(r'(\w+)\s*=\s*(.+);', line)
                if var_match:
                    var_name, expr = var_match.groups()
                    if expr.startswith('storage['):
                        match = re.match(r'storage\s*\[\s*["\']?(\w+)["\']?\s*\]', expr)
                        if match:
                            key = match.group(1)
                            opcodes.append(f'LOAD:{key}')
                            opcodes.append(f'STORE_MEM:{var_name}')

        opcodes.append('FUNC_END')
        return opcodes


class ContractExecutor:
    def __init__(self):
        self.vm = SimpleVM()

    def deploy_contract(self, compiled_contract: Dict[str, Any], deployer_address: str, value: int = 0) -> str:
        contract_address = self._generate_contract_address(deployer_address)
        contract_data = {
            'address': contract_address,
            'compiled': compiled_contract,
            'storage': {},
            'balance': value,
            'deployer': deployer_address,
            'functions': compiled_contract.get('functions', {})
        }
        self.vm.contracts[contract_address] = contract_data
        return contract_address

    def call_function(self, contract_address: str, function_name: str, params: Dict[str, Any],
                      caller: str, value: int = 0, is_readonly: bool = False) -> Any:
        contract = self.vm.contracts.get(contract_address)
        if not contract:
            raise Exception(f"Contract {contract_address} not found")

        functions = contract.get('functions', {})
        func_data = functions.get(function_name)
        if not func_data:
            raise Exception(f"Function {function_name} not found")

        self.vm.reset()
        self.vm.memory.update(params)
        self.vm.memory['msg.sender'] = caller
        self.vm.memory['msg.value'] = value

        if not is_readonly and value > 0:
            contract['balance'] += value

        bytecode = ContractCompiler._compile_function(function_name, func_data, contract.get('state_variables', {}))

        result = None
        for opcode in bytecode:
            result = self._execute_opcode(opcode, contract, is_readonly)
            if opcode == 'RETURN':
                break

        return result

    def _execute_opcode(self, opcode: str, contract: Dict[str, Any], is_readonly: bool) -> Any:
        parts = opcode.split(':', 1)
        op = parts[0]
        arg = parts[1] if len(parts) > 1 else None

        if op == 'FUNC_START' or op == 'FUNC_END':
            return None

        if op == 'PUSH':
            self.vm.memory['__stack__'] = arg
            return arg

        if op == 'LOAD_PARAM':
            val = self.vm.memory.get(arg, 0)
            self.vm.memory['__stack__'] = val
            return val

        if op == 'LOAD':
            val = contract['storage'].get(arg, 0)
            self.vm.memory['__stack__'] = val
            return val

        if op == 'STORE':
            if not is_readonly:
                value = self.vm.memory.get('__stack__', 0)
                contract['storage'][arg] = value
            return None

        if op == 'STORE_SENDER':
            if not is_readonly:
                contract['storage'][arg] = self.vm.memory.get('msg.sender')
            return None

        if op == 'STORE_VALUE':
            if not is_readonly:
                contract['storage'][arg] = self.vm.memory.get('msg.value')
            return None

        if op == 'STORE_MEM':
            value = self.vm.memory.get('__stack__', 0)
            self.vm.memory[arg] = value
            return None

        if op == 'RETURN':
            return self.vm.memory.get('__stack__')

        return None

    def get_contract_storage(self, contract_address: str) -> Dict[str, Any]:
        contract = self.vm.contracts.get(contract_address)
        if not contract:
            return {}
        return contract.get('storage', {}).copy()

    def get_contract(self, contract_address: str) -> Optional[Dict[str, Any]]:
        return self.vm.contracts.get(contract_address)

    def get_all_contracts(self) -> Dict[str, Dict[str, Any]]:
        return self.vm.contracts.copy()

    def _generate_contract_address(self, deployer: str) -> str:
        deployer_clean = deployer.replace('0x', '')
        nonce = len([c for c in self.vm.contracts.values() if c.get('deployer') == deployer])
        data = f"{deployer_clean}{nonce}"
        hash_result = hashlib.sha256(data.encode()).hexdigest()[:40]
        return '0x' + hash_result
