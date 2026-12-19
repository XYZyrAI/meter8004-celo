// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import { ERC20Permit } from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";

/**
 * @title MockUSDm
 * @notice Mintable ERC-20 + EIP-2612 Permit mock matching Mento USDm (18 dec) or USDC (6 dec).
 * @dev FOR TESTS ONLY. Never deploy to mainnet.
 */
contract MockUSDm is ERC20, ERC20Permit {
    uint8 private immutable _customDecimals;

    constructor(
        string memory name_,
        string memory symbol_,
        uint8 decimals_
    ) ERC20(name_, symbol_) ERC20Permit(name_) {
        _customDecimals = decimals_;
    }

    function decimals() public view override returns (uint8) {
        return _customDecimals;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function burn(address from, uint256 amount) external {
        _burn(from, amount);
    }
}

/**
 * @title MockNonBoolUSDm
 * @notice ERC-20 mock whose `transfer` and `transferFrom` return no boolean (USDT-style),
 *         used to verify SafeERC20 compatibility inside {Meter8004Settlement}.
 * @dev FOR TESTS ONLY. Never deploy to mainnet.
 */
contract MockNonBoolUSDm {
    string public name = "NonBool USDm";
    string public symbol = "nbUSDm";
    uint8 public constant decimals = 18;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function approve(address spender, uint256 amount) external {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
    }

    function transfer(address to, uint256 amount) external {
        require(balanceOf[msg.sender] >= amount, "INSUFFICIENT_BALANCE");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        emit Transfer(msg.sender, to, amount);
    }

    function transferFrom(address from, address to, uint256 amount) external {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "INSUFFICIENT_ALLOWANCE");
        require(balanceOf[from] >= amount, "INSUFFICIENT_BALANCE");
        allowance[from][msg.sender] = allowed - amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}

/**
 * @title MockReentrantUSDm
 * @notice Malicious ERC-20 mock that attempts reentrancy into a configured target
 *         during `transfer` and `transferFrom` callbacks.
 * @dev FOR TESTS ONLY. Never deploy to mainnet.
 */
contract MockReentrantUSDm is ERC20 {
    address public attackTarget;
    bytes public attackCalldata;
    bool public armed;
    bool public reentrancySucceeded;

    constructor() ERC20("Reentrant USDm", "rUSDm") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function arm(address target, bytes calldata data) external {
        attackTarget = target;
        attackCalldata = data;
        armed = true;
        reentrancySucceeded = false;
    }

    function disarm() external {
        armed = false;
    }

    function transfer(address to, uint256 value) public override returns (bool) {
        bool ok = super.transfer(to, value);
        _tryReenter();
        return ok;
    }

    function transferFrom(address from, address to, uint256 value) public override returns (bool) {
        bool ok = super.transferFrom(from, to, value);
        _tryReenter();
        return ok;
    }

    function _tryReenter() internal {
        if (!armed) return;
        armed = false;
        (bool success, ) = attackTarget.call(attackCalldata);
        if (success) {
            reentrancySucceeded = true;
        }
    }
}
